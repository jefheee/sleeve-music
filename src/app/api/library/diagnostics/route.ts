import { NextResponse } from "next/server";
import { findExactDuplicates, findOrphans, findSemanticDuplicates } from "@/core/classifier/diagnostics";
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
    const { data: playlists } = await db
      .from("playlists")
      .select("id, spotify_playlist_id, name, image_url, track_count, excluded_from_auto, is_owned, last_synced_at")
      .eq("user_id", uid)
      .order("name", { ascending: true });

    const { rows, meta } = await loadLibrary(uid);
    const liked = rows.filter((r) => r.sourceType === "liked");
    const playlistRows = rows.filter((r) => r.sourceType === "playlist");

    const monitored = new Set((playlists ?? []).filter((p) => !p.excluded_from_auto).map((p) => p.id));
    const orphans = findOrphans(liked, playlistRows, monitored);

    const byPlaylist = new Map<string, typeof playlistRows>();
    for (const row of playlistRows) {
      if (!row.playlistId) continue;
      const list = byPlaylist.get(row.playlistId) ?? [];
      list.push(row);
      byPlaylist.set(row.playlistId, list);
    }

    const label = (trackId: string) => meta.get(trackId) ?? { title: trackId, artists: "", script: "latin", country: null };

    const duplicateGroups: {
      playlistId: string;
      playlistName: string;
      exact: { trackId: string; title: string; artists: string; count: number }[];
      similar: {
        titleNorm: string;
        trackIds: string[];
        title: string;
        matchedTitles: string[];
        artists: string;
        count: number;
      }[];
    }[] = [];
    const duplicateCountByPlaylist: Record<string, number> = {};
    let exactTotal = 0;
    let semanticTotal = 0;

    for (const p of playlists ?? []) {
      const list = byPlaylist.get(p.id) ?? [];
      const exact = findExactDuplicates(list);
      const similar = findSemanticDuplicates(list);
      exactTotal += exact.length;
      semanticTotal += similar.length;
      duplicateCountByPlaylist[p.id] = exact.length + similar.length;
      if (exact.length + similar.length === 0) continue;
      duplicateGroups.push({
        playlistId: p.id,
        playlistName: p.name,
        exact: exact.map((g) => ({ trackId: g.trackId, title: label(g.trackId).title, artists: label(g.trackId).artists, count: g.positions.length })),
        similar: similar.map((g) => ({
          titleNorm: g.titleNorm,
          trackIds: g.trackIds,
          title: label(g.trackIds[0]).title,
          matchedTitles: g.trackIds.slice(1).map((id) => label(id).title),
          artists: label(g.trackIds[0]).artists,
          count: g.positions.length,
        })),
      });
    }

    return NextResponse.json({
      summary: {
        likedCount: liked.length,
        orphanCount: orphans.length,
        exactDuplicateCount: exactTotal,
        semanticDuplicateCount: semanticTotal,
        playlistCount: playlists?.length ?? 0,
        monitoredPlaylistCount: monitored.size,
      },
      playlists: (playlists ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        imageUrl: p.image_url,
        trackCount: p.track_count,
        excludedFromAuto: p.excluded_from_auto,
        isOwned: p.is_owned,
        duplicateCount: duplicateCountByPlaylist[p.id] ?? 0,
        lastSyncedAt: p.last_synced_at,
      })),
      orphans: orphans.slice(0, 2000).map((o) => {
        const m = label(o.trackId);
        return { trackId: o.trackId, title: m.title, artists: m.artists, script: m.script, country: m.country };
      }),
      duplicateGroups: duplicateGroups.slice(0, 300),
    });
  } catch {
    return NextResponse.json({ error: "diagnostics_failed" }, { status: 500 });
  }
}
