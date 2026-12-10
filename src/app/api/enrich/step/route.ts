import { NextResponse } from "next/server";
import { findOrphans } from "@/core/classifier/diagnostics";
import {
  enrichTrackBatch,
  type CatalogTrackForEnrichment,
} from "@/core/enrichment/orchestrator";
import { requireSession } from "@/lib/api/guards";
import { loadLibrary } from "@/lib/library/load";
import type { ExternalProviderName } from "@/lib/supabase/database.types";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const BATCH_SIZE = 15;

export async function POST() {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;
  const uid = auth.session.uid;

  try {
    const db = createSupabaseServiceRoleClient();

    const [{ data: playlists }, { rows }, { data: limits }] = await Promise.all([
      db.from("playlists").select("id, excluded_from_auto").eq("user_id", uid),
      loadLibrary(uid),
      db.from("api_rate_limits").select("provider, retry_after_at"),
    ]);

    const monitored = new Set(
      (playlists ?? []).filter((p) => !p.excluded_from_auto).map((p) => p.id),
    );
    const liked = rows.filter((r) => r.sourceType === "liked");
    const playlistRows = rows.filter((r) => r.sourceType === "playlist");
    const orphanIds = new Set(
      findOrphans(liked, playlistRows, monitored).map((o) => o.trackId),
    );

    const allUserTrackIds = [...new Set(rows.map((r) => r.trackId))];
    if (allUserTrackIds.length === 0) {
      return NextResponse.json({
        processed: 0,
        remainingPending: 0,
        done: true,
        rateLimitedProviders: [],
      });
    }

    // Prioritize orphan track IDs first, then playlist/liked tracks
    const orderedIds = [
      ...allUserTrackIds.filter((id) => orphanIds.has(id)),
      ...allUserTrackIds.filter((id) => !orphanIds.has(id)),
    ];

    const pendingTracks: CatalogTrackForEnrichment[] = [];
    let totalPendingCount = 0;

    for (let i = 0; i < orderedIds.length; i += 200) {
      const slice = orderedIds.slice(i, i + 200);
      const { data } = await db
        .from("tracks_catalog")
        .select(
          "spotify_track_id, isrc, title, title_norm, artists_json, artist_norm, duration_ms, script_detected, origin_country, primary_language, macro_genres_json, micro_genres_json, community_tags_json, audio_features_json, deezer_track_id, itunes_preview_url, enrichment_sources_json, enrichment_status",
        )
        .in("spotify_track_id", slice)
        .in("enrichment_status", ["pending", "failed"]);

      const byId = new Map((data ?? []).map((row) => [row.spotify_track_id, row]));
      for (const id of slice) {
        const row = byId.get(id);
        if (!row) continue;
        totalPendingCount += 1;
        if (pendingTracks.length < BATCH_SIZE) {
          pendingTracks.push(row as unknown as CatalogTrackForEnrichment);
        }
      }
    }

    if (pendingTracks.length === 0) {
      return NextResponse.json({
        processed: 0,
        remainingPending: 0,
        done: true,
        rateLimitedProviders: [],
      });
    }

    const nowMs = Date.now();
    const cooldownProviders = new Set<ExternalProviderName>();
    for (const row of limits ?? []) {
      if (row.retry_after_at && new Date(row.retry_after_at).getTime() > nowMs) {
        cooldownProviders.add(row.provider);
      }
    }

    const result = await enrichTrackBatch(pendingTracks, { cooldownProviders });

    for (const upd of result.updates) {
      await db
        .from("tracks_catalog")
        .update({
          origin_country: upd.origin_country,
          primary_language: upd.primary_language,
          macro_genres_json: upd.macro_genres_json,
          micro_genres_json: upd.micro_genres_json,
          community_tags_json: upd.community_tags_json,
          audio_features_json: upd.audio_features_json,
          deezer_track_id: upd.deezer_track_id,
          itunes_preview_url: upd.itunes_preview_url,
          enrichment_sources_json: upd.enrichment_sources_json,
          enrichment_status: upd.enrichment_status,
          enriched_at: upd.enriched_at,
        })
        .eq("spotify_track_id", upd.spotify_track_id);
    }

    for (const rl of result.rateLimitedProviders) {
      await db
        .from("api_rate_limits")
        .update({
          retry_after_at: new Date(Date.now() + rl.retryAfterSeconds * 1000).toISOString(),
        })
        .eq("provider", rl.provider);
    }

    const remainingPending = Math.max(0, totalPendingCount - result.updates.length);
    return NextResponse.json({
      processed: result.updates.length,
      remainingPending,
      done: remainingPending === 0,
      rateLimitedProviders: result.rateLimitedProviders,
    });
  } catch {
    return NextResponse.json({ error: "enrich_step_failed" }, { status: 500 });
  }
}
