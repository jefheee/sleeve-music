export type SpotifyItemSource = "playlist" | "liked";

export interface SpotifyImage {
  url: string;
  height: number | null;
  width: number | null;
}

export interface SpotifyArtistRef {
  id: string | null;
  name: string;
  uri: string | null;
}

export interface SpotifyTrackPayload {
  id: string | null;
  uri: string;
  name: string;
  duration_ms: number;
  explicit: boolean;
  popularity: number;
  is_local: boolean;
  isrc: string | null;
  album_name: string | null;
  release_date: string | null;
  images: SpotifyImage[];
  artists: SpotifyArtistRef[];
  linked_from_uri: string | null;
}

export interface SpotifyPlaylistSummary {
  id: string;
  uri: string;
  name: string;
  description: string | null;
  image_url: string | null;
  snapshot_id: string;
  track_count: number;
  is_owned: boolean;
  is_collaborative: boolean;
}

export interface SpotifyPlaylistEntry {
  added_at: string | null;
  added_by: string | null;
  position: number;
  track: SpotifyTrackPayload;
}

export interface SpotifyPageResult<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
  hasNext: boolean;
}

export interface SpotifyAdapterConfig {
  maxRateLimitWaitSeconds: number;
  maxRetries: number;
}

export interface SpotifyAdapter {
  /** Lists user playlists via `/v1/me/playlists` (limit <= 50). */
  listUserPlaylists(
    accessToken: string,
    offset?: number,
    limit?: number,
  ): Promise<SpotifyPageResult<SpotifyPlaylistSummary>>;

  /** Lists playlist tracks via 2026 `/v1/playlists/{id}/items` (limit <= 100). */
  listPlaylistItems(
    accessToken: string,
    playlistId: string,
    offset?: number,
    limit?: number,
  ): Promise<SpotifyPageResult<SpotifyPlaylistEntry>>;

  /** Lists user Liked Songs via `/v1/me/tracks` (limit <= 50). */
  listLikedTracks(
    accessToken: string,
    offset?: number,
    limit?: number,
  ): Promise<SpotifyPageResult<SpotifyPlaylistEntry>>;

  /** Checks whether a playlist changed since last known `snapshot_id`. */
  hasSnapshotChanged(
    accessToken: string,
    playlistId: string,
    knownSnapshotId: string | null,
  ): Promise<{ changed: boolean; currentSnapshotId: string }>;
}
