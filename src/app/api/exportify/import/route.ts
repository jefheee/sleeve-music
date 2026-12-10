import { NextResponse, type NextRequest } from "next/server";
import { importRecordToCatalogSeed, parseExportifyCsv } from "@/core/exportify";
import { requireSession } from "@/lib/api/guards";
import type { Json } from "@/lib/supabase/database.types";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const MAX_CSV_BYTES = 10 * 1024 * 1024; // 10 MB cap

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function POST(request: NextRequest) {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;

  let csvText = "";
  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "missing_file" }, { status: 400 });
      }
      if (file.size > MAX_CSV_BYTES) {
        return NextResponse.json({ error: "file_too_large" }, { status: 413 });
      }
      csvText = await file.text();
    } else {
      const body = (await request.json().catch(() => null)) as { csvText?: unknown } | null;
      if (!body || typeof body.csvText !== "string") {
        return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
      }
      if (Buffer.byteLength(body.csvText, "utf8") > MAX_CSV_BYTES) {
        return NextResponse.json({ error: "file_too_large" }, { status: 413 });
      }
      csvText = body.csvText;
    }

    const parsed = parseExportifyCsv(csvText);
    if (parsed.records.length === 0) {
      return NextResponse.json({
        totalRows: parsed.totalRows,
        validTracks: 0,
        hydratedCount: 0,
        skippedRows: parsed.skippedRows,
      });
    }

    // Deduplicate by spotify_track_id within the uploaded CSV
    const deduped = new Map(parsed.records.map((r) => [r.spotifyTrackId, r]));
    const trackIds = [...deduped.keys()];
    const db = createSupabaseServiceRoleClient();

    // Load existing catalog rows so we never overwrite richer metadata
    const existingById = new Map<
      string,
      {
        isrc: string | null;
        record_label: string | null;
        macro_genres_json: Json;
        micro_genres_json: Json;
        audio_features_json: Json | null;
        enrichment_sources_json: Json;
      }
    >();

    for (const part of chunk(trackIds, 200)) {
      const { data } = await db
        .from("tracks_catalog")
        .select(
          "spotify_track_id, isrc, record_label, macro_genres_json, micro_genres_json, audio_features_json, enrichment_sources_json",
        )
        .in("spotify_track_id", part);
      for (const row of data ?? []) {
        existingById.set(row.spotify_track_id, row);
      }
    }

    let hydratedCount = 0;
    const upsertRows = [];

    for (const record of deduped.values()) {
      const seed = importRecordToCatalogSeed(record);
      const existing = existingById.get(record.spotifyTrackId);

      const mergedIsrc = existing?.isrc || seed.isrc;
      const mergedLabel = existing?.record_label || seed.record_label;

      const existingMacros = Array.isArray(existing?.macro_genres_json)
        ? (existing.macro_genres_json as string[])
        : [];
      const mergedMacros =
        existingMacros.length > 0 ? existingMacros : seed.macro_genres_json;

      const existingMicros = Array.isArray(existing?.micro_genres_json)
        ? (existing.micro_genres_json as string[])
        : [];
      const mergedMicros =
        existingMicros.length > 0 ? existingMicros : seed.micro_genres_json;

      const existingAudio =
        existing?.audio_features_json && typeof existing.audio_features_json === "object"
          ? (existing.audio_features_json as Record<string, Json>)
          : null;
      const incomingAudio = seed.audio_features_json as Record<string, Json> | null;
      const mergedAudio =
        existingAudio && Object.keys(existingAudio).length > 0
          ? { ...(incomingAudio ?? {}), ...existingAudio }
          : incomingAudio;

      const existingSources = Array.isArray(existing?.enrichment_sources_json)
        ? (existing.enrichment_sources_json as string[])
        : [];
      const hasNewEnrichment = Boolean(
        seed.audio_features_json || seed.record_label || seed.macro_genres_json.length > 0,
      );
      const mergedSources = hasNewEnrichment
        ? [...new Set([...existingSources, "exportify_csv"])]
        : existingSources;

      if (hasNewEnrichment) hydratedCount += 1;

      upsertRows.push({
        spotify_track_id: seed.spotify_track_id,
        isrc: mergedIsrc,
        title: seed.title,
        title_norm: seed.title_norm,
        artists_json: seed.artists_json as unknown as Json,
        artist_norm: seed.artist_norm,
        album_name: seed.album_name,
        release_date: seed.release_date,
        duration_ms: seed.duration_ms,
        popularity: seed.popularity,
        explicit: seed.explicit,
        record_label: mergedLabel,
        script_detected: seed.script_detected,
        origin_country: seed.origin_country,
        macro_genres_json: mergedMacros as unknown as Json,
        micro_genres_json: mergedMicros as unknown as Json,
        audio_features_json: mergedAudio as Json | null,
        enrichment_sources_json: mergedSources as unknown as Json,
        enrichment_status: mergedAudio ? ("partial" as const) : ("pending" as const),
      });
    }

    for (const part of chunk(upsertRows, 200)) {
      const { error } = await db
        .from("tracks_catalog")
        .upsert(part, { onConflict: "spotify_track_id" });
      if (error) throw new Error("catalog_import_upsert_failed");
    }

    return NextResponse.json({
      totalRows: parsed.totalRows,
      validTracks: deduped.size,
      hydratedCount,
      skippedRows: parsed.skippedRows,
    });
  } catch {
    return NextResponse.json({ error: "import_failed" }, { status: 500 });
  }
}
