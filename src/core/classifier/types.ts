import type { AcousticFeatures, MacroGenre } from "@/core/enrichment";
import type { DetectedScript } from "@/lib/supabase/database.types";

export type ClassificationConfidence = "high" | "doubt" | "outlier";

export interface SignalBreakdown {
  culturalScriptCountry: number; // 0..1
  macroMicroGenre: number; // 0..1
  playlistSemantics: number; // 0..1
  libraryCooccurrence: number; // 0..1
  varianceWeightedAcoustics: number; // 0..1
}

export interface PlaylistProfileVector {
  playlistId: string;
  name: string;
  description: string | null;
  centroid: Partial<AcousticFeatures> | null;
  variance: Partial<AcousticFeatures> | null;
  semanticTokens: string[];
  dominantScripts: DetectedScript[];
  dominantCountries: string[];
  dominantMacroGenres: MacroGenre[];
  dominantMicroGenres: string[];
  memberArtistsNormalized: string[];
}

export interface TrackClassificationInput {
  spotifyTrackId: string;
  titleNorm: string;
  artistNorm: string;
  scriptDetected: DetectedScript;
  originCountry: string | null;
  primaryLanguage: string | null;
  macroGenres: MacroGenre[];
  microGenres: string[];
  audioFeatures: Partial<AcousticFeatures> | null;
}

export interface PlaylistAffinityScore {
  playlistId: string;
  playlistName: string;
  affinityPercent: number; // 0..100
  confidence: ClassificationConfidence;
  breakdown: SignalBreakdown;
  primaryReason: string;
}

export interface OutlierDetectionResult {
  playlistId: string;
  spotifyTrackId: string;
  affinityPercent: number;
  outlierReason: string;
}

export interface OrphanCluster {
  clusterId: string;
  suggestedName: string;
  dominantScript: DetectedScript;
  dominantMacroGenre: MacroGenre;
  trackIds: string[];
}

export interface AdaptiveClassifier {
  scoreTrackForPlaylists(
    track: TrackClassificationInput,
    playlists: PlaylistProfileVector[],
  ): PlaylistAffinityScore[];

  detectPlaylistOutliers(
    playlist: PlaylistProfileVector,
    tracks: TrackClassificationInput[],
    thresholdPercent?: number,
  ): OutlierDetectionResult[];

  clusterOrphanTracks(tracks: TrackClassificationInput[]): OrphanCluster[];
}
