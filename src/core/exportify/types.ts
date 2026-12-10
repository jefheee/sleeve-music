export const EXPORTIFY_COLUMNS = [
  "Track URI",
  "ISRC",
  "Track Name",
  "Album Name",
  "Artist Name(s)",
  "Release Date",
  "Duration (ms)",
  "Popularity",
  "Explicit",
  "Added By",
  "Added At",
  "Genres",
  "Record Label",
  "Danceability",
  "Energy",
  "Key",
  "Loudness",
  "Mode",
  "Speechiness",
  "Acousticness",
  "Instrumentalness",
  "Liveness",
  "Valence",
  "Tempo",
  "Time Signature",
] as const;

export type ExportifyColumnName = (typeof EXPORTIFY_COLUMNS)[number];

export type ExportifyCsvRow = Record<ExportifyColumnName, string>;

export interface ExportPlaylistBundleInput {
  playlistName: string;
  rows: ExportifyCsvRow[];
}

export interface ExportifyService {
  serializePlaylistCsv(rows: ExportifyCsvRow[]): string;
  exportPlaylistsZip(playlists: ExportPlaylistBundleInput[]): Promise<Blob>;
  parseExportifyCsv(csvText: string): ExportifyCsvRow[];
}
