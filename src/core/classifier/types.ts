import type { AcousticFeatures, MacroGenre } from "@/core/enrichment/types";
import type { DetectedScript } from "@/lib/supabase/database.types";

export type RecommendationConfidence = "high" | "doubt" | "low";

export interface AcousticVectorNormalized {
  danceability?: number;
  energy?: number;
  valence?: number;
  acousticness?: number;
  instrumentalness?: number;
  speechiness?: number;
  /** Tempo normalized into 0..1 via (tempo - 50) / 160 */
  tempo?: number;
}

export interface PlaylistMoodBias {
  energy?: "high" | "low";
  valence?: "high" | "low";
  acousticness?: "high";
  tempo?: "high" | "low";
}

export interface PlaylistSemanticPriors {
  targetScripts: DetectedScript[];
  targetCountries: string[];
  targetMacroGenres: MacroGenre[];
  targetMicroGenres: string[];
  targetDecades: number[];
  moodBias: PlaylistMoodBias;
  tokens: string[];
}

export interface PlaylistProfile {
  playlistId: string;
  name: string;
  description: string | null;
  trackCount: number;
  centroid: AcousticVectorNormalized;
  variance: AcousticVectorNormalized;
  scriptDistribution: Partial<Record<DetectedScript, number>>;
  countryDistribution: Record<string, number>;
  macroGenreDistribution: Partial<Record<MacroGenre, number>>;
  microGenreDistribution: Record<string, number>;
  tagWeights: Record<string, number>;
  artistCounts: Record<string, number>;
  labelCounts: Record<string, number>;
  decadeCounts: Record<string, number>;
  semanticPriors: PlaylistSemanticPriors;
}

export interface ClassifierTrack {
  spotifyTrackId: string;
  title: string;
  artists: string;
  titleNorm: string;
  artistNorm: string;
  releaseDate: string | null;
  recordLabel: string | null;
  scriptDetected: DetectedScript;
  originCountry: string | null;
  primaryLanguage: string | null;
  macroGenres: MacroGenre[];
  microGenres: string[];
  communityTags: { tag: string; weight: number }[];
  audioFeatures: Partial<AcousticFeatures> | null;
}

export interface SignalBreakdown {
  cultural: number;
  genreTags: number;
  semantics: number;
  cooccurrence: number;
  acoustics: number | null;
}

export interface LocalizedText {
  "pt-BR": string;
  "en-US": string;
}

export interface TrackRecommendation {
  playlistId: string;
  playlistName: string;
  score: number; // 0..100
  confidence: RecommendationConfidence;
  needsEnrichment: boolean;
  breakdown: SignalBreakdown;
  explanation: LocalizedText;
}

export interface LibraryIdfWeights {
  scriptIdf: Partial<Record<DetectedScript, number>>;
  countryIdf: Record<string, number>;
  totalPlaylists: number;
}

export interface PlaylistOutlier {
  playlistId: string;
  playlistName: string;
  spotifyTrackId: string;
  title: string;
  artists: string;
  scriptDetected: DetectedScript;
  originCountry: string | null;
  currentScore: number;
  reason: LocalizedText;
  suggestedAlternative: {
    playlistId: string;
    playlistName: string;
    score: number;
  } | null;
}

export interface OrphanClusterProposal {
  clusterId: string;
  suggestedName: LocalizedText;
  dominantScript: DetectedScript;
  dominantMacroGenre: MacroGenre;
  topMicroGenres: string[];
  averageBpm: number | null;
  tracks: {
    spotifyTrackId: string;
    title: string;
    artists: string;
    scriptDetected: DetectedScript;
    originCountry: string | null;
    bpm: number | null;
  }[];
}
