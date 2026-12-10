import type { DetectedScript } from "@/lib/supabase/database.types";

export type EnrichmentSourceId =
  | "reccobeats"
  | "lastfm"
  | "musicbrainz"
  | "deezer"
  | "itunes"
  | "wikidata";

export const MACRO_GENRES = [
  "electronic",
  "rock",
  "post-punk",
  "pop",
  "hip-hop",
  "r-and-b",
  "mpb",
  "sertanejo",
  "funk-br",
  "pagode-samba",
  "jazz",
  "classical",
  "metal",
  "indie",
  "folk-country",
  "latin",
  "j-pop",
  "k-pop",
  "ambient",
  "slavic-eastern",
  "other",
] as const;

export type MacroGenre = (typeof MACRO_GENRES)[number];

export interface AcousticFeatures {
  danceability: number;
  energy: number;
  key: number;
  loudness: number;
  mode: number;
  speechiness: number;
  acousticness: number;
  instrumentalness: number;
  liveness: number;
  valence: number;
  tempo: number;
  time_signature: number;
}

export interface WeightedTag {
  tag: string;
  weight: number;
  source: EnrichmentSourceId;
}

export interface EnrichmentInput {
  spotifyTrackId: string;
  isrc: string | null;
  title: string;
  artists: string[];
  albumName: string | null;
  durationMs: number;
}

export interface EnrichmentPatch {
  scriptDetected?: DetectedScript;
  originCountry?: string | null;
  primaryLanguage?: string | null;
  macroGenres?: MacroGenre[];
  microGenres?: string[];
  communityTags?: WeightedTag[];
  audioFeatures?: Partial<AcousticFeatures>;
  /** Permanent Deezer numeric track ID only — never store temporary MP3 URLs. */
  deezerTrackId?: number | null;
  itunesPreviewUrl?: string | null;
  recordLabel?: string | null;
}

export interface EnrichmentProvider {
  readonly id: EnrichmentSourceId;
  readonly priority: number;
  supports(input: EnrichmentInput): boolean;
  enrich(input: EnrichmentInput): Promise<EnrichmentPatch>;
}

export interface EnrichmentOrchestrator {
  registerProvider(provider: EnrichmentProvider): void;
  enrichTrack(input: EnrichmentInput): Promise<EnrichmentPatch>;
}
