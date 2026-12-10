import { NextResponse, type NextRequest } from "next/server";
import { findOrphans } from "@/core/classifier/diagnostics";
import {
  enrichTrackBatch,
  type ArtistCachedKnowledge,
  type CatalogTrackForEnrichment,
} from "@/core/enrichment/orchestrator";
import { requireSession } from "@/lib/api/guards";
import { loadLibrary } from "@/lib/library/load";
import type { ExternalProviderName, Json } from "@/lib/supabase/database.types";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const BATCH_SIZE = 40;
const ESSENTIAL_SAMPLE_PER_PLAYLIST = 20;

export async function POST(request: NextRequest) {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;
  const uid = auth.session.uid;

  const body = (await request.json().catch(() => ({}))) as { scope?: string };
  const scope: "essential" | "full" = body.scope === "full" ? "full" : "essential";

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

    const sampledPlaylistIds = new Set<string>();
    const perPlaylistCount = new Map<string, number>();
    for (const row of playlistRows) {
      if (!row.playlistId || !monitored.has(row.playlistId)) continue;
      const count = perPlaylistCount.get(row.playlistId) ?? 0;
      if (count < ESSENTIAL_SAMPLE_PER_PLAYLIST) {
        sampledPlaylistIds.add(row.trackId);
        perPlaylistCount.set(row.playlistId, count + 1);
      }
    }

    const allUserTrackIds = [...new Set(rows.map((r) => r.trackId))];
    const essentialOrderedIds = [
      ...[...orphanIds],
      ...[...sampledPlaylistIds].filter((id) => !orphanIds.has(id)),
    ];
    const essentialSet = new Set(essentialOrderedIds);
    const targetOrderedIds =
      scope === "essential"
        ? essentialOrderedIds
        : [
            ...essentialOrderedIds,
            ...allUserTrackIds.filter((id) => !essentialSet.has(id)),
          ];

    if (targetOrderedIds.length === 0) {
      return NextResponse.json({
        processed: 0,
        done: true,
        scope,
        rateLimitedProviders: [],
      });
    }

    // Atomic multi-worker claim via SQL RPC (FOR UPDATE SKIP LOCKED + 45s stale recovery)
    const { data: claimedRows, error: claimError } = await db.rpc(
      "sleeve_claim_enrich_batch",
      {
        p_track_ids: targetOrderedIds,
        p_limit: BATCH_SIZE,
      },
    );

    if (claimError) throw new Error("enrich_claim_failed");
    const claimedIds = (claimedRows ?? []).map((r) => r.spotify_track_id);

    if (claimedIds.length === 0) {
      return NextResponse.json({
        processed: 0,
        done: true,
        scope,
        rateLimitedProviders: [],
      });
    }

    const { data: trackRows } = await db
      .from("tracks_catalog")
      .select(
        "spotify_track_id, isrc, title, title_norm, artists_json, artist_norm, duration_ms, script_detected, origin_country, primary_language, macro_genres_json, micro_genres_json, community_tags_json, audio_features_json, deezer_track_id, itunes_preview_url, enrichment_sources_json",
      )
      .in("spotify_track_id", claimedIds);

    const pendingTracks = (trackRows ?? []) as unknown as CatalogTrackForEnrichment[];
    if (pendingTracks.length === 0) {
      return NextResponse.json({
        processed: 0,
        done: true,
        scope,
        rateLimitedProviders: [],
      });
    }

    // Pre-populate Artist Metadata Cache in 1 SQL query
    const batchArtists = [...new Set(pendingTracks.map((t) => t.artist_norm).filter(Boolean))];
    const artistCache = new Map<string, ArtistCachedKnowledge>();
    if (batchArtists.length > 0) {
      const { data: knownArtists } = await db
        .from("tracks_catalog")
        .select("artist_norm, macro_genres_json, micro_genres_json, origin_country")
        .in("artist_norm", batchArtists)
        .eq("enrichment_status", "complete")
        .limit(200);

      for (const row of knownArtists ?? []) {
        if (artistCache.has(row.artist_norm)) continue;
        const macros = Array.isArray(row.macro_genres_json)
          ? row.macro_genres_json.filter((v): v is string => typeof v === "string")
          : [];
        const micros = Array.isArray(row.micro_genres_json)
          ? row.micro_genres_json.filter((v): v is string => typeof v === "string")
          : [];
        if (macros.length > 0) {
          artistCache.set(row.artist_norm, {
            macroGenres: macros,
            microGenres: micros,
            originCountry: row.origin_country,
          });
        }
      }
    }

    const nowMs = Date.now();
    const cooldownProviders = new Set<ExternalProviderName>();
    for (const row of limits ?? []) {
      if (row.retry_after_at && new Date(row.retry_after_at).getTime() > nowMs) {
        cooldownProviders.add(row.provider);
      }
    }

    const result = await enrichTrackBatch(pendingTracks, {
      artistCache,
      cooldownProviders,
    });

    const sourceById = new Map(pendingTracks.map((t) => [t.spotify_track_id, t]));
    const bulkRows = result.updates.map((upd) => {
      const src = sourceById.get(upd.spotify_track_id)!;
      return {
        spotify_track_id: upd.spotify_track_id,
        title: src.title,
        title_norm: src.title_norm,
        artist_norm: src.artist_norm,
        origin_country: upd.origin_country,
        primary_language: upd.primary_language,
        macro_genres_json: upd.macro_genres_json as Json,
        micro_genres_json: upd.micro_genres_json as Json,
        community_tags_json: upd.community_tags_json as Json,
        audio_features_json: upd.audio_features_json as Json | null,
        deezer_track_id: upd.deezer_track_id,
        itunes_preview_url: upd.itunes_preview_url,
        enrichment_sources_json: upd.enrichment_sources_json as Json,
        enrichment_status: upd.enrichment_status,
        enriched_at: upd.enriched_at,
      };
    });

    if (bulkRows.length > 0) {
      await db
        .from("tracks_catalog")
        .upsert(bulkRows, { onConflict: "spotify_track_id" });
    }

    for (const rl of result.rateLimitedProviders) {
      await db
        .from("api_rate_limits")
        .update({
          retry_after_at: new Date(Date.now() + rl.retryAfterSeconds * 1000).toISOString(),
        })
        .eq("provider", rl.provider);
    }

    return NextResponse.json({
      processed: result.updates.length,
      done: claimedIds.length < BATCH_SIZE,
      scope,
      rateLimitedProviders: result.rateLimitedProviders,
    });
  } catch {
    return NextResponse.json({ error: "enrich_step_failed" }, { status: 500 });
  }
}
