export const APP_BASE_FALLBACK = "http://127.0.0.1:3000";

export function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || APP_BASE_FALLBACK).replace(/\/$/, "");
}

export function appUrl(path: string): URL {
  return new URL(path, `${appBaseUrl()}/`);
}

export function spotifyRedirectUri(): string {
  return `${appBaseUrl()}/api/auth/spotify/callback`;
}

export const SPOTIFY_SCOPES = [
  "user-read-private",
  "user-read-email",
  "user-library-read",
  "user-library-modify",
  "playlist-read-private",
  "playlist-read-collaborative",
  "playlist-modify-public",
  "playlist-modify-private",
  "ugc-image-upload",
  "user-top-read",
  "user-follow-read",
  "user-recently-played",
].join(" ");
