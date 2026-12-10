import "server-only";
import { NextResponse } from "next/server";
import { SpotifyClient } from "@/core/spotify";
import { tokenProviderFor } from "@/core/spotify/token-service";
import { recordSpotifyRetryAfter } from "@/core/concurrency/coordinator";
import { getSession, type SessionPayload } from "@/lib/security/session";

export async function requireSession(): Promise<{ session: SessionPayload } | { response: NextResponse }> {
  const session = await getSession();
  if (!session) {
    return { response: NextResponse.json({ error: "unauthenticated" }, { status: 401 }) };
  }
  return { session };
}

export function spotifyClientForUser(userId: string): SpotifyClient {
  return new SpotifyClient({
    tokens: tokenProviderFor(userId),
    onRateLimited: (seconds) => recordSpotifyRetryAfter(seconds),
  });
}

export function reauthResponse(): NextResponse {
  return NextResponse.json({ error: "SPOTIFY_REAUTH_REQUIRED", code: "SPOTIFY_REAUTH_REQUIRED" }, { status: 401 });
}
