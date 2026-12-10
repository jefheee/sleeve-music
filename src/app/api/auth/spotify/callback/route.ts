import { NextResponse, type NextRequest } from "next/server";
import { SpotifyClient } from "@/core/spotify";
import { exchangeAuthorizationCode, saveTokens } from "@/core/spotify/token-service";
import { appUrl, spotifyRedirectUri } from "@/lib/auth/config";
import { upsertSpotifyUser } from "@/lib/auth/provision";
import { consumePkceCookie, createSession } from "@/lib/security/session";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const pkce = await consumePkceCookie();

  if (params.get("error")) {
    const reason = params.get("error") === "access_denied" ? "access_denied" : "failed";
    return NextResponse.redirect(appUrl(`/?auth=${reason}`));
  }

  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state || !pkce || pkce.state !== state) {
    return NextResponse.redirect(appUrl("/?auth=invalid_state"));
  }

  try {
    const tokens = await exchangeAuthorizationCode(code, pkce.verifier, spotifyRedirectUri());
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
    return NextResponse.redirect(appUrl("/dashboard"));
  } catch {
    return NextResponse.redirect(appUrl("/?auth=failed"));
  }
}
