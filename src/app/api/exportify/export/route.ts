import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  catalogItemToExportifyRow,
  sanitizeExportFilename,
  serializeExportifyCsv,
  type ExportableCatalogItem,
} from "@/core/exportify";
import { requireSession } from "@/lib/api/guards";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export const maxDuration = 60;

interface RawExportJoin {
  added_by: string | null;
  added_at: string | null;
  tracks_catalog: Omit<ExportableCatalogItem, "added_by" | "added_at"> | null;
}

const PAGE_SIZE = 1000;

async function fetchExportRows(userId: string, playlistId: string | "liked") {
  const db = createSupabaseServiceRoleClient();
  const rows: ExportableCatalogItem[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    let query = db
      .from("user_library_items")
      .select(
        "added_by, added_at, tracks_catalog(spotify_track_id, isrc, title, artists_json, album_name, release_date, duration_ms, popularity, explicit, record_label, macro_genres_json, micro_genres_json, audio_features_json)",
      )
      .eq("user_id", userId)
      .order("position", { ascending: true, nullsFirst: false })
      .range(from, from + PAGE_SIZE - 1);

    if (playlistId === "liked") {
      query = query.eq("source_type", "liked");
    } else {
      query = query.eq("source_type", "playlist").eq("playlist_id", playlistId);
    }

    const { data, error } = await query;
    if (error) throw new Error("export_query_failed");
    const batch = (data ?? []) as unknown as RawExportJoin[];

    for (const item of batch) {
      if (!item.tracks_catalog) continue;
      rows.push({
        ...item.tracks_catalog,
        added_by: item.added_by,
        added_at: item.added_at,
      });
    }
    if (batch.length < PAGE_SIZE) break;
  }

  return rows.map(catalogItemToExportifyRow);
}

export async function GET(request: NextRequest) {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;
  const uid = auth.session.uid;

  const playlistId = request.nextUrl.searchParams.get("playlistId") ?? "liked";
  let fileBaseName = "liked_songs";

  if (playlistId !== "liked") {
    if (!z.uuid().safeParse(playlistId).success) {
      return NextResponse.json({ error: "invalid_playlist_id" }, { status: 400 });
    }
    const db = createSupabaseServiceRoleClient();
    const { data: playlist } = await db
      .from("playlists")
      .select("name")
      .eq("id", playlistId)
      .eq("user_id", uid)
      .maybeSingle();
    if (!playlist) {
      return NextResponse.json({ error: "playlist_not_found" }, { status: 404 });
    }
    fileBaseName = sanitizeExportFilename(playlist.name);
  }

  try {
    const csvRows = await fetchExportRows(uid, playlistId);
    const csv = serializeExportifyCsv(csvRows);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileBaseName}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "export_failed" }, { status: 500 });
  }
}
