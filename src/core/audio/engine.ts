import type {
  AudioEngineConfig,
  AudioEngineState,
  AudioTrackDescriptor,
  ResolvedPreviewStream,
  ZeroDelayAudioEngine,
} from "./types";

export const DEFAULT_AUDIO_ENGINE_CONFIG: AudioEngineConfig = {
  prefetchWindowSize: 3,
  defaultVolume: 0.85,
};

/**
 * Contract stub for Sleeve's zero-delay AudioContext engine.
 * Designed around a single unlocked AudioContext for iOS PWA compatibility,
 * N+3 preview prefetching, and ephemeral Deezer URL resolution via `deezer_track_id`.
 */
export class SleeveAudioEngine implements ZeroDelayAudioEngine {
  private state: AudioEngineState = {
    activeTrackId: null,
    isPlaying: false,
    progressRatio: 0,
    durationSec: 30,
    elapsedSec: 0,
  };

  constructor(
    public readonly config: AudioEngineConfig = DEFAULT_AUDIO_ENGINE_CONFIG,
  ) {}

  async unlockFromGesture(): Promise<void> {
    // Phase 1/2: Initialize and resume singleton AudioContext on user gesture.
  }

  async resolveFreshPreview(
    track: AudioTrackDescriptor,
  ): Promise<ResolvedPreviewStream> {
    if (track.itunesPreviewUrl && !track.deezerTrackId) {
      return {
        spotifyTrackId: track.spotifyTrackId,
        provider: "itunes",
        streamUrl: track.itunesPreviewUrl,
        resolvedAtMs: Date.now(),
      };
    }

    return {
      spotifyTrackId: track.spotifyTrackId,
      provider: "none",
      streamUrl: null,
      resolvedAtMs: Date.now(),
    };
  }

  async prefetchAhead(
    queue: AudioTrackDescriptor[],
    currentIndex: number,
  ): Promise<void> {
    void queue;
    void currentIndex;
  }

  async playTrack(track: AudioTrackDescriptor): Promise<void> {
    this.state = {
      ...this.state,
      activeTrackId: track.spotifyTrackId,
      isPlaying: true,
    };
  }

  pause(): void {
    this.state = {
      ...this.state,
      isPlaying: false,
    };
  }

  getState(): AudioEngineState {
    return { ...this.state };
  }

  async dispose(): Promise<void> {
    this.pause();
  }
}
