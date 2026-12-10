import type { NextRequest } from "next/server";

export const APP_BASE_FALLBACK = "http://127.0.0.1:3000";

function normalizeLoopback(origin: string): string {
  try {
    const url = new URL(origin);
    if (url.hostname === "localhost") {
      url.hostname = "127.0.0.1";
    }
    return url.origin.replace(/\/$/, "");
  } catch {
    return origin.replace(/\/$/, "");
  }
}

export function appBaseUrl(request?: NextRequest | Request): string {
  if (request) {
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost || request.headers.get("host")?.split(",")[0]?.trim();
    if (host) {
      const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
      const proto = forwardedProto || (host.startsWith("127.0.0.1") || host.startsWith("localhost") ? "http" : "https");
      return normalizeLoopback(`${proto}://${host}`);
    }
    try {
      return normalizeLoopback(new URL(request.url).origin);
    } catch {
      // fall through to env fallback
    }
  }
  return normalizeLoopback(process.env.NEXT_PUBLIC_APP_URL || APP_BASE_FALLBACK);
}

export function appUrl(path: string, request?: NextRequest | Request): URL {
  return new URL(path, `${appBaseUrl(request)}/`);
}

export function spotifyRedirectUri(request?: NextRequest | Request): string {
  return `${appBaseUrl(request)}/api/auth/spotify/callback`;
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
  "user-read-recently-played",
].join(" ");
