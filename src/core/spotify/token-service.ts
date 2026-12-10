import "server-only";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { SpotifyReauthRequiredError } from "./errors";
import type { SpotifyTokenProvider } from "./types";

const TOKEN_URL = "https://accounts.spotify.com/api/token";
const EXPIRY_MARGIN_MS = 60_000;

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
}

/** Single-flight: concurrent callers for the same user share one refresh. */
const inflight = new Map<string, Promise<string>>();

function basicAuthHeader(): string {
  const id = process.env.SPOTIFY_CLIENT_ID?.trim();
  const secret = process.env.SPOTIFY_CLIENT_SECRET?.trim();
  if (!id || !secret) throw new Error("SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET are not configured.");
  return `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`;
}

export async function exchangeAuthorizationCode(code: string, verifier: string, redirectUri: string): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: basicAuthHeader() },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = "";
    try {
      const body = (await res.json()) as { error?: string; error_description?: string };
      if (body.error || body.error_description) {
        detail = `: ${[body.error, body.error_description].filter(Boolean).join(" - ")}`;
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(`Spotify token exchange failed (${res.status})${detail}`);
  }
  return (await res.json()) as TokenResponse;
}

export async function saveTokens(userId: string, tokens: TokenResponse, fallbackRefresh?: string, fallbackScope?: string): Promise<void> {
  const refresh = tokens.refresh_token ?? fallbackRefresh;
  if (!refresh) throw new Error("Missing refresh token.");
  const db = createSupabaseServiceRoleClient();
  const { error } = await db.from("spotify_tokens").upsert({
    user_id: userId,
    access_token_enc: encryptSecret(tokens.access_token),
    refresh_token_enc: encryptSecret(refresh),
    expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    scope: tokens.scope ?? fallbackScope ?? "",
  });
  if (error) throw new Error("Failed to persist Spotify tokens.");
}

async function loadTokens(userId: string) {
  const db = createSupabaseServiceRoleClient();
  const { data } = await db.from("spotify_tokens").select("*").eq("user_id", userId).maybeSingle();
  if (!data) throw new SpotifyReauthRequiredError();
  return {
    access: decryptSecret(data.access_token_enc),
    refresh: decryptSecret(data.refresh_token_enc),
    expiresAt: new Date(data.expires_at).getTime(),
    scope: data.scope,
  };
}

async function doRefresh(userId: string): Promise<string> {
  const stored = await loadTokens(userId);
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: basicAuthHeader() },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: stored.refresh }),
    cache: "no-store",
  });

  if (!res.ok) {
    if (res.status === 400 || res.status === 401) {
      // invalid_grant (refresh token revoked): drop the dead vault entry.
      await createSupabaseServiceRoleClient().from("spotify_tokens").delete().eq("user_id", userId);
      throw new SpotifyReauthRequiredError();
    }
    throw new Error(`Spotify token refresh failed (${res.status}).`);
  }

  const tokens = (await res.json()) as TokenResponse;
  await saveTokens(userId, tokens, stored.refresh, stored.scope);
  return tokens.access_token;
}

function singleFlightRefresh(userId: string): Promise<string> {
  let p = inflight.get(userId);
  if (!p) {
    p = doRefresh(userId).finally(() => inflight.delete(userId));
    inflight.set(userId, p);
  }
  return p;
}

export async function getAccessToken(userId: string): Promise<string> {
  const inFlight = inflight.get(userId);
  if (inFlight) return inFlight;
  const stored = await loadTokens(userId);
  if (stored.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return stored.access;
  return singleFlightRefresh(userId);
}

/** After a 401: reuse a token another request already renewed, otherwise refresh once. */
export async function refreshAfterUnauthorized(userId: string, staleToken: string): Promise<string> {
  const inFlight = inflight.get(userId);
  if (inFlight) return inFlight;
  const stored = await loadTokens(userId);
  if (stored.access !== staleToken) return stored.access;
  return singleFlightRefresh(userId);
}

export function tokenProviderFor(userId: string): SpotifyTokenProvider {
  return {
    getAccessToken: () => getAccessToken(userId),
    refreshAccessToken: (stale) => refreshAfterUnauthorized(userId, stale),
  };
}
