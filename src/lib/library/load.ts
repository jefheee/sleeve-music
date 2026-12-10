import "server-only";
import type { DiagnosticRow } from "@/core/classifier/diagnostics";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export interface LibraryTrackMeta {
  title: string;
  artists: string;
  script: string;
  country: string | null;
}

export interface LoadedLibrary {
  rows: DiagnosticRow[];
  meta: Map<string, LibraryTrackMeta>;
}

interface RawItem {
  source_type: "liked" | "playlist";
  playlist_id: string | null;
  spotify_track_id: string;
  position: number | null;
  tracks_catalog: {
    title: string;
    title_norm: string;
    artist_norm: string;
    duration_ms: number | null;
    artists_json: unknown;
    script_detected: string;
    origin_country: string | null;
  } | null;
}

const PAGE = 1000;

export async function loadLibrary(userId: string): Promise<LoadedLibrary> {
  const db = createSupabaseServiceRoleClient();
  const rows: DiagnosticRow[] = [];
  const meta = new Map<string, LibraryTrackMeta>();

  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("user_library_items")
      .select(
        "source_type, playlist_id, spotify_track_id, position, tracks_catalog(title, title_norm, artist_norm, duration_ms, artists_json, script_detected, origin_country)",
      )
      .eq("user_id", userId)
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error("library_load_failed");
    const items = (data ?? []) as unknown as RawItem[];

    for (const item of items) {
      const cat = item.tracks_catalog;
      rows.push({
        playlistId: item.playlist_id,
        sourceType: item.source_type,
        trackId: item.spotify_track_id,
        titleNorm: cat?.title_norm ?? "",
        artistNorm: cat?.artist_norm ?? "",
        durationMs: cat?.duration_ms ?? null,
        position: item.position,
      });
      if (cat && !meta.has(item.spotify_track_id)) {
        const names = Array.isArray(cat.artists_json)
          ? (cat.artists_json as { name?: string }[]).map((a) => a.name).filter(Boolean).join(", ")
          : "";
        meta.set(item.spotify_track_id, {
          title: cat.title,
          artists: names,
          script: cat.script_detected,
          country: cat.origin_country,
        });
      }
    }
    if (items.length < PAGE) break;
  }
  return { rows, meta };
}
