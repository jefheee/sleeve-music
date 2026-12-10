import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { SPOTIFY_SCOPES, appUrl, spotifyRedirectUri } from "@/lib/auth/config";
import { randomUrlToken, setPkceCookie } from "@/lib/security/session";

export async function GET(request: NextRequest) {
  if (request.nextUrl.hostname === "localhost") {
    const canonical = new URL(request.url);
    canonical.hostname = "127.0.0.1";
    return NextResponse.redirect(canonical);
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  if (!clientId) {
    return NextResponse.redirect(appUrl("/?auth=config_missing", request));
  }

  const verifier = randomUrlToken(48);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomUrlToken(24);

  try {
    await setPkceCookie(verifier, state);
  } catch (err) {
    console.error("[spotify/login] failed to sign PKCE cookie:", err);
    return NextResponse.redirect(appUrl("/?auth=config_missing", request));
  }

  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    scope: SPOTIFY_SCOPES,
    redirect_uri: spotifyRedirectUri(request),
    state,
    code_challenge_method: "S256",
    code_challenge: challenge,
  });

  const forceDialog =
    request.nextUrl.searchParams.get("switch") === "1" ||
    request.nextUrl.searchParams.get("prompt") === "login";
  if (forceDialog) {
    params.set("show_dialog", "true");
  }

  const url = new URL("https://accounts.spotify.com/authorize");
  url.search = params.toString();

  return NextResponse.redirect(url);
}
