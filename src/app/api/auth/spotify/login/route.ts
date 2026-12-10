import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { SPOTIFY_SCOPES, appUrl, spotifyRedirectUri } from "@/lib/auth/config";
import { randomUrlToken, setPkceCookie } from "@/lib/security/session";

export async function GET() {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  if (!clientId) {
    return NextResponse.redirect(appUrl("/?auth=config_missing"));
  }

  const verifier = randomUrlToken(48);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomUrlToken(24);
  await setPkceCookie(verifier, state);

  const url = new URL("https://accounts.spotify.com/authorize");
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    scope: SPOTIFY_SCOPES,
    redirect_uri: spotifyRedirectUri(),
    state,
    code_challenge_method: "S256",
    code_challenge: challenge,
  }).toString();

  return NextResponse.redirect(url);
}
