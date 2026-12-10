import { NextResponse } from "next/server";
import { findOrphans } from "@/core/classifier/diagnostics";
import { isLastFmConfigured } from "@/core/enrichment/providers/lastfm";
import { requireSession } from "@/lib/api/guards";
import { loadLibrary } from "@/lib/library/load";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export const maxDuration = 60;

export async function GET() {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;
  const uid = auth.session.uid;

  try {
    const db = createSupabaseServiceRoleClient();
    const [{ data: playlists }, { rows }] = await Promise.all([
      db.from("playlists").select("id, excluded_from_auto").eq("user_id", uid),
      loadLibrary(uid),
    ]);

    const monitored = new Set(
      (playlists ?? []).filter((p) => !p.excluded_from_auto).map((p) => p.id),
    );
    const liked = rows.filter((r) => r.sourceType === "liked");
    const playlistRows = rows.filter((r) => r.sourceType === "playlist");
    const orphanIds = new Set(
      findOrphans(liked, playlistRows, monitored).map((o) => o.trackId),
    );

    const uniqueIds = [...new Set(rows.map((r) => r.trackId))];
    let completeCount = 0;
    let partialCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    let orphanPendingCount = 0;

    for (let i = 0; i < uniqueIds.length; i += 250) {
      const slice = uniqueIds.slice(i, i + 250);
      const { data } = await db
        .from("tracks_catalog")
        .select("spotify_track_id, enrichment_status")
        .in("spotify_track_id", slice);

      for (const row of data ?? []) {
        if (row.enrichment_status === "complete") completeCount += 1;
        else if (row.enrichment_status === "partial") partialCount += 1;
        else if (row.enrichment_status === "failed") {
          failedCount += 1;
          if (orphanIds.has(row.spotify_track_id)) orphanPendingCount += 1;
        } else {
          pendingCount += 1;
          if (orphanIds.has(row.spotify_track_id)) orphanPendingCount += 1;
        }
      }
    }

    return NextResponse.json({
      totalUserTracks: uniqueIds.length,
      completeCount,
      partialCount,
      pendingCount,
      failedCount,
      orphanPendingCount,
      activeProviders: {
        reccobeats: true,
        lastfm: isLastFmConfigured(),
        musicbrainz: true,
        deezer: true,
        itunes: true,
      },
    });
  } catch {
    return NextResponse.json({ error: "enrich_status_failed" }, { status: 500 });
  }
}
