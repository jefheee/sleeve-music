import { NextResponse } from "next/server";
import {
  buildExportifyZipBuffer,
  catalogItemToExportifyRow,
  type ExportableCatalogItem,
  type ExportPlaylistBundleInput,
} from "@/core/exportify";
import { requireSession } from "@/lib/api/guards";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export const maxDuration = 60;

interface RawAllJoin {
  source_type: "liked" | "playlist";
  playlist_id: string | null;
  added_by: string | null;
  added_at: string | null;
  tracks_catalog: Omit<ExportableCatalogItem, "added_by" | "added_at"> | null;
}

const PAGE_SIZE = 1000;

export async function GET() {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;
  const uid = auth.session.uid;

  try {
    const db = createSupabaseServiceRoleClient();
    const { data: playlists } = await db
      .from("playlists")
      .select("id, name")
      .eq("user_id", uid)
      .order("name", { ascending: true });

    const playlistNameById = new Map((playlists ?? []).map((p) => [p.id, p.name]));
    const grouped = new Map<string, ExportableCatalogItem[]>();

    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await db
        .from("user_library_items")
        .select(
          "source_type, playlist_id, added_by, added_at, tracks_catalog(spotify_track_id, isrc, title, artists_json, album_name, release_date, duration_ms, popularity, explicit, record_label, macro_genres_json, micro_genres_json, audio_features_json)",
        )
        .eq("user_id", uid)
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw new Error("export_all_query_failed");
      const batch = (data ?? []) as unknown as RawAllJoin[];

      for (const item of batch) {
        if (!item.tracks_catalog) continue;
        const key = item.source_type === "liked" ? "liked" : (item.playlist_id ?? "liked");
        const list = grouped.get(key) ?? [];
        list.push({
          ...item.tracks_catalog,
          added_by: item.added_by,
          added_at: item.added_at,
        });
        grouped.set(key, list);
      }

      if (batch.length < PAGE_SIZE) break;
    }

    const bundles: ExportPlaylistBundleInput[] = [];
    const likedItems = grouped.get("liked");
    if (likedItems && likedItems.length > 0) {
      bundles.push({
        playlistName: "liked_songs",
        rows: likedItems.map(catalogItemToExportifyRow),
      });
    }

    for (const [id, name] of playlistNameById.entries()) {
      const items = grouped.get(id) ?? [];
      bundles.push({
        playlistName: name,
        rows: items.map(catalogItemToExportifyRow),
      });
    }

    const zipBytes = await buildExportifyZipBuffer(bundles);
    const body = Buffer.from(zipBytes);

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="sleeve-exportify-library.zip"',
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "export_all_failed" }, { status: 500 });
  }
}
