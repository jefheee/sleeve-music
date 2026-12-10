import type {
  AdaptiveClassifier,
  OrphanCluster,
  OutlierDetectionResult,
  PlaylistAffinityScore,
  PlaylistProfileVector,
  TrackClassificationInput,
} from "./types";

/**
 * Stub for the 5-Signal Adaptive Classifier Engine.
 * Full mathematical scoring, outlier detection, and orphan clustering arrive in Phase 2.
 */
export class FiveSignalAdaptiveClassifier implements AdaptiveClassifier {
  scoreTrackForPlaylists(
    track: TrackClassificationInput,
    playlists: PlaylistProfileVector[],
  ): PlaylistAffinityScore[] {
    void track;
    void playlists;
    throw new Error(
      "FiveSignalAdaptiveClassifier.scoreTrackForPlaylists is scheduled for Phase 2.",
    );
  }

  detectPlaylistOutliers(
    playlist: PlaylistProfileVector,
    tracks: TrackClassificationInput[],
    thresholdPercent = 35,
  ): OutlierDetectionResult[] {
    void playlist;
    void tracks;
    void thresholdPercent;
    throw new Error(
      "FiveSignalAdaptiveClassifier.detectPlaylistOutliers is scheduled for Phase 2.",
    );
  }

  clusterOrphanTracks(tracks: TrackClassificationInput[]): OrphanCluster[] {
    void tracks;
    throw new Error(
      "FiveSignalAdaptiveClassifier.clusterOrphanTracks is scheduled for Phase 2.",
    );
  }
}
