import JSZip from "jszip";
import Papa from "papaparse";
import type { AcousticFeatures } from "@/core/enrichment/types";
import { resolveMacroGenre } from "@/core/enrichment/taxonomy";
import {
  buildCatalogSeed,
  detectScript,
  normalizeArtist,
  normalizeTitle,
  originCountryFromIsrc,
} from "@/core/enrichment/normalizer";
import {
  createEmptyExportifyRow,
  ExportifyCsvRowSchema,
  extractSpotifyTrackId,
  sanitizeExportFilename,
} from "./schema";
import {
  EXPORTIFY_COLUMNS,
  type ExportifyCsvRow,
  type ExportPlaylistBundleInput,
} from "./types";

export interface ExportableCatalogItem {
  spotify_track_id: string;
  isrc: string | null;
  title: string;
  artists_json: unknown;
  album_name: string | null;
  release_date: string | null;
  duration_ms: number | null;
  popularity: number | null;
  explicit: boolean;
  record_label: string | null;
  macro_genres_json: unknown;
  micro_genres_json: unknown;
  audio_features_json: unknown;
  added_by: string | null;
  added_at: string | null;
}

export interface ParsedExportifyImportRecord {
  spotifyTrackId: string;
  title: string;
  artists: { id: string | null; name: string }[];
  albumName: string | null;
  releaseDate: string | null;
  durationMs: number | null;
  popularity: number | null;
  explicit: boolean;
  isrc: string | null;
  recordLabel: string | null;
  rawGenres: string[];
  macroGenres: string[];
  audioFeatures: Partial<AcousticFeatures> | null;
}

export interface ParseExportifyResult {
  totalRows: number;
  records: ParsedExportifyImportRecord[];
  skippedRows: number;
}

function asString(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

function parseOptionalNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function parseOptionalInt(raw: string | undefined): number | null {
  const num = parseOptionalNumber(raw);
  return num === null ? null : Math.round(num);
}

function readAudioFeatures(row: ExportifyCsvRow): Partial<AcousticFeatures> | null {
  const map: Partial<AcousticFeatures> = {};
  const pairs: [keyof AcousticFeatures, string][] = [
    ["danceability", row.Danceability],
    ["energy", row.Energy],
    ["key", row.Key],
    ["loudness", row.Loudness],
    ["mode", row.Mode],
    ["speechiness", row.Speechiness],
    ["acousticness", row.Acousticness],
    ["instrumentalness", row.Instrumentalness],
    ["liveness", row.Liveness],
    ["valence", row.Valence],
    ["tempo", row.Tempo],
    ["time_signature", row["Time Signature"]],
  ];

  let count = 0;
  for (const [key, rawVal] of pairs) {
    const parsed = parseOptionalNumber(rawVal);
    if (parsed !== null) {
      map[key] = parsed;
      count += 1;
    }
  }
  return count > 0 ? map : null;
}

/** Converts a DB library+catalog item into the canonical 25-column Exportify row. */
export function catalogItemToExportifyRow(item: ExportableCatalogItem): ExportifyCsvRow {
  const artists = Array.isArray(item.artists_json)
    ? (item.artists_json as { name?: string }[])
        .map((a) => (a?.name ?? "").replace(/,/g, "\\,"))
        .filter(Boolean)
        .join(", ")
    : "";

  const genres: string[] = [];
  if (Array.isArray(item.micro_genres_json)) {
    for (const g of item.micro_genres_json) {
      if (typeof g === "string" && g.trim()) genres.push(g.trim());
    }
  }
  if (genres.length === 0 && Array.isArray(item.macro_genres_json)) {
    for (const g of item.macro_genres_json) {
      if (typeof g === "string" && g.trim()) genres.push(g.trim());
    }
  }

  const af =
    item.audio_features_json && typeof item.audio_features_json === "object"
      ? (item.audio_features_json as Partial<AcousticFeatures>)
      : {};

  return createEmptyExportifyRow({
    "Track URI": `spotify:track:${item.spotify_track_id}`,
    ISRC: item.isrc ?? "",
    "Track Name": item.title,
    "Album Name": item.album_name ?? "",
    "Artist Name(s)": artists,
    "Release Date": item.release_date ?? "",
    "Duration (ms)": item.duration_ms != null ? String(item.duration_ms) : "",
    Popularity: item.popularity != null ? String(item.popularity) : "",
    Explicit: item.explicit ? "true" : "false",
    "Added By": item.added_by ? `spotify:user:${item.added_by}` : "",
    "Added At": item.added_at ?? "",
    Genres: genres.join(", "),
    "Record Label": item.record_label ?? "",
    Danceability: asString(af.danceability),
    Energy: asString(af.energy),
    Key: asString(af.key),
    Loudness: asString(af.loudness),
    Mode: asString(af.mode),
    Speechiness: asString(af.speechiness),
    Acousticness: asString(af.acousticness),
    Instrumentalness: asString(af.instrumentalness),
    Liveness: asString(af.liveness),
    Valence: asString(af.valence),
    Tempo: asString(af.tempo),
    "Time Signature": asString(af.time_signature),
  });
}

/** Serializes Exportify rows into RFC 4180 CSV with the exact 25 headers in exact order. */
export function serializeExportifyCsv(rows: ExportifyCsvRow[]): string {
  const orderedData = rows.map((row) => EXPORTIFY_COLUMNS.map((col) => row[col] ?? ""));
  return Papa.unparse(
    {
      fields: [...EXPORTIFY_COLUMNS],
      data: orderedData,
    },
    {
      quotes: true,
      newline: "\n",
    },
  );
}

/** Builds a ZIP archive containing sanitized `.csv` files for each playlist bundle. */
export async function buildExportifyZipBuffer(
  playlists: ExportPlaylistBundleInput[],
): Promise<Uint8Array> {
  const zip = new JSZip();
  const usedNames = new Map<string, number>();

  for (const bundle of playlists) {
    const base = sanitizeExportFilename(bundle.playlistName);
    const seen = usedNames.get(base) ?? 0;
    usedNames.set(base, seen + 1);
    const filename = seen === 0 ? `${base}.csv` : `${base}_${seen + 1}.csv`;
    zip.file(filename, serializeExportifyCsv(bundle.rows));
  }

  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** Splits escaped artist names (preserving `\,` inside artist names). */
function splitArtists(raw: string): { id: string | null; name: string }[] {
  if (!raw.trim()) return [];
  const placeholder = "\u0000";
  return raw
    .replace(/\\,/g, placeholder)
    .split(",")
    .map((part) => part.replaceAll(placeholder, ",").trim())
    .filter(Boolean)
    .map((name) => ({ id: null, name }));
}

function normalizeRawRow(raw: Record<string, unknown>): ExportifyCsvRow {
  const pick = (...keys: string[]): string => {
    for (const k of keys) {
      const v = raw[k];
      if (typeof v === "string") return v;
      if (typeof v === "number" || typeof v === "boolean") return String(v);
    }
    return "";
  };

  return createEmptyExportifyRow({
    "Track URI": pick("Track URI"),
    ISRC: pick("ISRC"),
    "Track Name": pick("Track Name"),
    "Album Name": pick("Album Name"),
    "Artist Name(s)": pick("Artist Name(s)"),
    "Release Date": pick("Release Date", "Album Release Date"),
    "Duration (ms)": pick("Duration (ms)", "Track Duration (ms)"),
    Popularity: pick("Popularity"),
    Explicit: pick("Explicit"),
    "Added By": pick("Added By"),
    "Added At": pick("Added At"),
    Genres: pick("Genres", "Artist Genres"),
    "Record Label": pick("Record Label", "Label"),
    Danceability: pick("Danceability"),
    Energy: pick("Energy"),
    Key: pick("Key"),
    Loudness: pick("Loudness"),
    Mode: pick("Mode"),
    Speechiness: pick("Speechiness"),
    Acousticness: pick("Acousticness"),
    Instrumentalness: pick("Instrumentalness"),
    Liveness: pick("Liveness"),
    Valence: pick("Valence"),
    Tempo: pick("Tempo"),
    "Time Signature": pick("Time Signature"),
  });
}

/** Parses and validates an Exportify CSV string into structured hydration records. */
export function parseExportifyCsv(csvText: string): ParseExportifyResult {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  const parsed = Papa.parse<Record<string, unknown>>(cleaned, {
    header: true,
    skipEmptyLines: "greedy",
  });

  const records: ParsedExportifyImportRecord[] = [];
  let skippedRows = 0;

  for (const raw of parsed.data) {
    const normalized = normalizeRawRow(raw);
    const validated = ExportifyCsvRowSchema.safeParse(normalized);
    if (!validated.success) {
      skippedRows += 1;
      continue;
    }

    const row = validated.data;
    const spotifyTrackId = extractSpotifyTrackId(row["Track URI"]);
    if (!spotifyTrackId) {
      skippedRows += 1;
      continue;
    }

    const rawGenres = row.Genres.split(",")
      .map((g) => g.trim().toLowerCase())
      .filter(Boolean);
    const macroGenres = [...new Set(rawGenres.map((g) => resolveMacroGenre(g)).filter((m) => m !== "other"))];

    records.push({
      spotifyTrackId,
      title: row["Track Name"].trim(),
      artists: splitArtists(row["Artist Name(s)"]),
      albumName: row["Album Name"].trim() || null,
      releaseDate: row["Release Date"].trim() || null,
      durationMs: parseOptionalInt(row["Duration (ms)"]),
      popularity: parseOptionalInt(row.Popularity),
      explicit: row.Explicit.trim().toLowerCase() === "true",
      isrc: row.ISRC.trim().toUpperCase() || null,
      recordLabel: row["Record Label"].trim() || null,
      rawGenres,
      macroGenres,
      audioFeatures: readAudioFeatures(row),
    });
  }

  return {
    totalRows: parsed.data.length,
    records,
    skippedRows,
  };
}

/** Helper to turn a parsed Exportify import record into a safe tracks_catalog seed. */
export function importRecordToCatalogSeed(record: ParsedExportifyImportRecord) {
  const base = buildCatalogSeed({
    id: record.spotifyTrackId,
    uri: `spotify:track:${record.spotifyTrackId}`,
    title: record.title,
    artists: record.artists,
    albumName: record.albumName,
    releaseDate: record.releaseDate,
    durationMs: record.durationMs,
    popularity: record.popularity,
    explicit: record.explicit,
    isrc: record.isrc,
  });

  return {
    ...base,
    title_norm: normalizeTitle(record.title) || base.title_norm,
    artist_norm: normalizeArtist(record.artists[0]?.name ?? ""),
    script_detected: detectScript(`${record.title} ${record.artists.map((a) => a.name).join(" ")}`),
    origin_country: originCountryFromIsrc(record.isrc),
    record_label: record.recordLabel,
    macro_genres_json: record.macroGenres,
    micro_genres_json: record.rawGenres,
    audio_features_json: record.audioFeatures,
  };
}
