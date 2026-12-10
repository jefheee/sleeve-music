import { NextResponse, type NextRequest } from "next/server";
import { SpotifyClient } from "@/core/spotify";
import { SpotifyApiError } from "@/core/spotify/errors";
import { exchangeAuthorizationCode, saveTokens } from "@/core/spotify/token-service";
import { appUrl, spotifyRedirectUri } from "@/lib/auth/config";
import { upsertSpotifyUser } from "@/lib/auth/provision";
import { consumePkceCookie, createSession } from "@/lib/security/session";

function isConfigError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.message.includes("not configured") ||
    err.message.includes("must be 64 hex characters") ||
    err.message.includes("Missing NEXT_PUBLIC_SUPABASE_URL")
  );
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const pkce = await consumePkceCookie();

  const oauthError = params.get("error");
  if (oauthError) {
    console.error("[spotify/callback] OAuth error from Spotify:", oauthError, params.get("error_description"));
    const reason = oauthError === "access_denied" ? "access_denied" : "failed";
    return NextResponse.redirect(appUrl(`/?auth=${reason}`, request));
  }

  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state || !pkce || pkce.state !== state) {
    console.error("[spotify/callback] invalid PKCE state", {
      hasCode: Boolean(code),
      hasState: Boolean(state),
      hasPkceCookie: Boolean(pkce),
      stateMatches: Boolean(pkce && state && pkce.state === state),
    });
    return NextResponse.redirect(appUrl("/?auth=invalid_state", request));
  }

  try {
    const tokens = await exchangeAuthorizationCode(code, pkce.verifier, spotifyRedirectUri(request));
    const client = new SpotifyClient({
      tokens: {
        getAccessToken: async () => tokens.access_token,
        refreshAccessToken: async () => tokens.access_token,
      },
    });
    const me = await client.getMe();
    const userId = await upsertSpotifyUser(me);
    await saveTokens(userId, tokens);
    await createSession(userId, me.id);
    return NextResponse.redirect(appUrl("/dashboard", request));
  } catch (err) {
    console.error("[spotify/callback] authentication failed:", err);
    if (err instanceof SpotifyApiError && err.status === 403) {
      return NextResponse.redirect(appUrl("/?auth=forbidden", request));
    }
    if (isConfigError(err)) {
      return NextResponse.redirect(appUrl("/?auth=config_missing", request));
    }
    return NextResponse.redirect(appUrl("/?auth=failed", request));
  }
}
