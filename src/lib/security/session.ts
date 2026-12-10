import { cookies } from "next/headers";
import { randomUrlToken, signPayload, verifySignedPayload } from "./crypto";

export const SESSION_COOKIE = "sleeve_session";
export const PKCE_COOKIE = "sleeve_pkce";
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const PKCE_TTL_SECONDS = 10 * 60;

export interface SessionPayload {
  uid: string;
  spid: string;
  exp: number;
}

export interface PkceCookiePayload {
  verifier: string;
  state: string;
  exp: number;
}

const isProd = () => process.env.NODE_ENV === "production";

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: isProd(),
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export async function createSession(uid: string, spid: string): Promise<void> {
  const payload: SessionPayload = {
    uid,
    spid,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  (await cookies()).set(SESSION_COOKIE, signPayload(payload), cookieOptions(SESSION_TTL_SECONDS));
}

export async function clearSession(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, "", { ...cookieOptions(0), maxAge: 0 });
}

export async function getSession(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const payload = verifySignedPayload<SessionPayload>(token);
  if (!payload || typeof payload.uid !== "string" || payload.exp < Date.now() / 1000) {
    return null;
  }
  return payload;
}

export async function setPkceCookie(verifier: string, state: string): Promise<void> {
  const payload: PkceCookiePayload = {
    verifier,
    state,
    exp: Math.floor(Date.now() / 1000) + PKCE_TTL_SECONDS,
  };
  (await cookies()).set(PKCE_COOKIE, signPayload(payload), cookieOptions(PKCE_TTL_SECONDS));
}

export async function consumePkceCookie(): Promise<PkceCookiePayload | null> {
  const store = await cookies();
  const payload = verifySignedPayload<PkceCookiePayload>(store.get(PKCE_COOKIE)?.value);
  store.set(PKCE_COOKIE, "", { ...cookieOptions(0), maxAge: 0 });
  if (!payload || payload.exp < Date.now() / 1000) return null;
  return payload;
}

export { randomUrlToken };
