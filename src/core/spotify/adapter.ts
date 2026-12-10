import type {
  SpotifyAdapter,
  SpotifyAdapterConfig,
  SpotifyPageResult,
  SpotifyPlaylistEntry,
  SpotifyPlaylistSummary,
} from "./types";

export const DEFAULT_SPOTIFY_ADAPTER_CONFIG: SpotifyAdapterConfig = {
  maxRateLimitWaitSeconds: 60,
  maxRetries: 3,
};

/**
 * Spotify 2026 Web API endpoints used by Sleeve.
 * Uses `/v1/playlists/{id}/items` instead of deprecated legacy paths.
 */
export const SPOTIFY_ENDPOINTS = {
  mePlaylists: "https://api.spotify.com/v1/me/playlists",
  meTracks: "https://api.spotify.com/v1/me/tracks",
  playlistItems: (playlistId: string) =>
    `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}/items`,
  playlistMeta: (playlistId: string) =>
    `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}?fields=id,snapshot_id`,
} as const;

/**
 * Stub implementation of SpotifyAdapter for Phase 0.
 * Concrete HTTP execution with 429 Retry-After + single-flight refresh lands in Phase 1.
 */
export class SpotifyWebAdapter implements SpotifyAdapter {
  constructor(
    public readonly config: SpotifyAdapterConfig = DEFAULT_SPOTIFY_ADAPTER_CONFIG,
  ) {}

  async listUserPlaylists(): Promise<
    SpotifyPageResult<SpotifyPlaylistSummary>
  > {
    throw new Error(
      "SpotifyWebAdapter.listUserPlaylists is scheduled for Phase 1 implementation.",
    );
  }

  async listPlaylistItems(): Promise<SpotifyPageResult<SpotifyPlaylistEntry>> {
    throw new Error(
      "SpotifyWebAdapter.listPlaylistItems is scheduled for Phase 1 implementation.",
    );
  }

  async listLikedTracks(): Promise<SpotifyPageResult<SpotifyPlaylistEntry>> {
    throw new Error(
      "SpotifyWebAdapter.listLikedTracks is scheduled for Phase 1 implementation.",
    );
  }

  async hasSnapshotChanged(): Promise<{
    changed: boolean;
    currentSnapshotId: string;
  }> {
    throw new Error(
      "SpotifyWebAdapter.hasSnapshotChanged is scheduled for Phase 1 implementation.",
    );
  }
}
