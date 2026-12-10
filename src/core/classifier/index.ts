export { clusterUnmatchedOrphans } from "./clusterer";
export {
  findExactDuplicates,
  findOrphans,
  findSemanticDuplicates,
  SEMANTIC_DURATION_TOLERANCE_MS,
} from "./diagnostics";
export type {
  DiagnosticRow,
  ExactDuplicateGroup,
  SemanticDuplicateGroup,
} from "./diagnostics";
export {
  classifyConfidence,
  computeLibraryIdf,
  computeVarianceWeightedAcoustics,
  scoreTrackAgainstPlaylist,
  scoreTrackForPlaylists,
  trackHasAudioData,
  trackHasGenreData,
} from "./engine";
export { detectPlaylistOutliers } from "./outliers";
export { parsePlaylistPriors } from "./playlist-priors";
export {
  ACOUSTIC_DIMENSIONS,
  buildPlaylistProfile,
  extractAcousticVector,
  extractDecade,
  normalizeTempo,
} from "./profiler";
export type {
  AcousticVectorNormalized,
  ClassifierTrack,
  LibraryIdfWeights,
  LocalizedText,
  OrphanClusterProposal,
  PlaylistMoodBias,
  PlaylistOutlier,
  PlaylistProfile,
  PlaylistSemanticPriors,
  RecommendationConfidence,
  SignalBreakdown,
  TrackRecommendation,
} from "./types";
