export type PreviewSourceProvider = "deezer" | "itunes" | "none";

export interface AudioTrackDescriptor {
  spotifyTrackId: string;
  deezerTrackId: string | null;
  itunesPreviewUrl: string | null;
}

export interface ResolvedPreviewStream {
  spotifyTrackId: string;
  provider: PreviewSourceProvider;
  streamUrl: string | null;
  resolvedAtMs: number;
}

export interface AudioEngineConfig {
  /** Number of upcoming tracks to prefetch ahead of the active triage card (N+3). */
  prefetchWindowSize: number;
  defaultVolume: number;
}

export interface AudioEngineState {
  activeTrackId: string | null;
  isPlaying: boolean;
  progressRatio: number;
  durationSec: number;
  elapsedSec: number;
}

export interface ZeroDelayAudioEngine {
  unlockFromGesture(): Promise<void>;
  prefetchAhead(queue: AudioTrackDescriptor[], currentIndex: number): Promise<void>;
  playTrack(track: AudioTrackDescriptor): Promise<void>;
  pause(): void;
  getState(): AudioEngineState;
  dispose(): Promise<void>;
}
