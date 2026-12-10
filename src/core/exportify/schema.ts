import { z } from "zod";
import { EXPORTIFY_COLUMNS, type ExportifyCsvRow } from "./types";

/**
 * Zod schema validating all 25 Exportify CSV columns for safe import
 * into `tracks_catalog` without trusting external CSV headers blindly.
 */
export const ExportifyCsvRowSchema = z.object({
  "Track URI": z.string().min(1),
  ISRC: z.string(),
  "Track Name": z.string().min(1),
  "Album Name": z.string(),
  "Artist Name(s)": z.string(),
  "Release Date": z.string(),
  "Duration (ms)": z.string(),
  Popularity: z.string(),
  Explicit: z.string(),
  "Added By": z.string(),
  "Added At": z.string(),
  Genres: z.string(),
  "Record Label": z.string(),
  Danceability: z.string(),
  Energy: z.string(),
  Key: z.string(),
  Loudness: z.string(),
  Mode: z.string(),
  Speechiness: z.string(),
  Acousticness: z.string(),
  Instrumentalness: z.string(),
  Liveness: z.string(),
  Valence: z.string(),
  Tempo: z.string(),
  "Time Signature": z.string(),
});

export function hasAllExportifyHeaders(headers: readonly string[]): boolean {
  const headerSet = new Set(headers.map((h) => h.trim()));
  return EXPORTIFY_COLUMNS.every((col) => headerSet.has(col));
}

export function sanitizeExportFilename(playlistName: string): string {
  return (
    playlistName
      .replace(/[\x00-\x1F\x7F/\\<>:;"|=,.?*[\] ]+/g, "_")
      .toLowerCase() || "playlist"
  );
}

export function extractSpotifyTrackId(trackUri: string): string | null {
  const match = trackUri.trim().match(/^spotify:track:([A-Za-z0-9]{22})$/);
  return match ? match[1] : null;
}

export function createEmptyExportifyRow(
  overrides: Partial<ExportifyCsvRow> = {},
): ExportifyCsvRow {
  const base = {} as ExportifyCsvRow;
  for (const col of EXPORTIFY_COLUMNS) {
    base[col] = overrides[col] ?? "";
  }
  return base;
}
