import { NextResponse } from "next/server";
import { findOrphans } from "@/core/classifier/diagnostics";
import { requireSession } from "@/lib/api/guards";
import { loadLibrary } from "@/lib/library/load";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const ESSENTIAL_SAMPLE_PER_PLAYLIST = 20;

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

    const essentialIds = new Set<string>(orphanIds);
    const perPlaylistCount = new Map<string, number>();
    for (const row of playlistRows) {
      if (!row.playlistId || !monitored.has(row.playlistId)) continue;
      const count = perPlaylistCount.get(row.playlistId) ?? 0;
      if (count < ESSENTIAL_SAMPLE_PER_PLAYLIST) {
        essentialIds.add(row.trackId);
        perPlaylistCount.set(row.playlistId, count + 1);
      }
    }

    const uniqueIds = [...new Set(rows.map((r) => r.trackId))];
    let libraryCompleted = 0;
    let essentialCompleted = 0;
    let orphansCompleted = 0;

    // Parallel chunks (4 at a time) for sub-second status queries on 13,000+ track libraries
    const slices: string[][] = [];
    for (let i = 0; i < uniqueIds.length; i += 300) {
      slices.push(uniqueIds.slice(i, i + 300));
    }

    for (let i = 0; i < slices.length; i += 4) {
      const group = slices.slice(i, i + 4);
      const results = await Promise.all(
        group.map((slice) =>
          db
            .from("tracks_catalog")
            .select("spotify_track_id, enrichment_status")
            .in("spotify_track_id", slice),
        ),
      );
      for (const res of results) {
        for (const row of res.data ?? []) {
          const isDone =
            row.enrichment_status === "complete" || row.enrichment_status === "partial";
          if (!isDone) continue;
          libraryCompleted += 1;
          if (essentialIds.has(row.spotify_track_id)) essentialCompleted += 1;
          if (orphanIds.has(row.spotify_track_id)) orphansCompleted += 1;
        }
      }
    }

    return NextResponse.json({
      essentialTotal: essentialIds.size,
      essentialCompleted,
      orphansTotal: orphanIds.size,
      orphansCompleted,
      libraryTotal: uniqueIds.length,
      libraryCompleted,
      pendingEssential: Math.max(0, essentialIds.size - essentialCompleted),
      pendingFull: Math.max(0, uniqueIds.length - libraryCompleted),
      activeProviders: {
        reccobeats: true,
        deezer: true,
        itunes: true,
      },
    });
  } catch {
    return NextResponse.json({ error: "enrich_status_failed" }, { status: 500 });
  }
}
