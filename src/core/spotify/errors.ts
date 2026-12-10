export class SpotifyReauthRequiredError extends Error {
  readonly code = "SPOTIFY_REAUTH_REQUIRED" as const;
  constructor(message = "Spotify session expired or revoked. Reconnect required.") {
    super(message);
    this.name = "SpotifyReauthRequiredError";
  }
}

export class SpotifyRateLimitedError extends Error {
  readonly code = "SPOTIFY_RATE_LIMITED" as const;
  constructor(public readonly retryAfterSeconds: number) {
    super(`Spotify rate limited; retry after ${retryAfterSeconds}s.`);
    this.name = "SpotifyRateLimitedError";
  }
}

export class SpotifyApiError extends Error {
  readonly code = "SPOTIFY_API_ERROR" as const;
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "SpotifyApiError";
  }
}

export function isReauthError(error: unknown): error is SpotifyReauthRequiredError {
  return error instanceof SpotifyReauthRequiredError;
}
