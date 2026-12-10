export interface SpotifyMe {
  id: string;
  displayName: string | null;
  avatarUrl: string | null;
  country: string | null;
}

export interface NormalizedTrack {
  id: string;
  uri: string;
  title: string;
  artists: { id: string | null; name: string }[];
  albumName: string | null;
  releaseDate: string | null;
  durationMs: number | null;
  popularity: number | null;
  explicit: boolean;
  isrc: string | null;
}

export interface LibraryEntry {
  track: NormalizedTrack;
  addedAt: string | null;
  addedBy: string | null;
  position: number;
}

export interface SpotifyPage<T> {
  items: T[];
  total: number;
  offset: number;
  limit: number;
  /** Raw item count returned by Spotify (including skipped null/local/episode items). */
  rawCount: number;
  /** Items dropped by defensive sanitization (null track, local, non-track). */
  skippedCount: number;
}

export interface SpotifyPlaylistSummary {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  snapshotId: string | null;
  trackCount: number;
  ownerId: string | null;
  isCollaborative: boolean;
}

export interface SpotifyArtistProfile {
  id: string;
  name: string;
  genres: string[];
}

export interface SpotifyTokenProvider {
  getAccessToken(): Promise<string>;
  /** Called after a 401 with the stale token; must return a fresh token. */
  refreshAccessToken(staleToken: string): Promise<string>;
}

export interface SpotifyClientOptions {
  tokens: SpotifyTokenProvider;
  /** Invoked on 429 so the caller can persist api_rate_limits.retry_after_at. */
  onRateLimited?: (retryAfterSeconds: number) => void | Promise<void>;
  /** Max seconds to wait inline for a 429 before surfacing SpotifyRateLimitedError. */
  maxInlineRetryAfterSeconds?: number;
  fetchImpl?: typeof fetch;
}
