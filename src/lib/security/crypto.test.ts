import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  signPayload,
  verifySignedPayload,
} from "./crypto";

describe("AES-256-GCM & HMAC-SHA256 security utilities", () => {
  const keyA = randomBytes(32);
  const keyB = randomBytes(32);

  it("encrypts and decrypts Spotify tokens round-trip with random IVs", () => {
    const token = "BQD-sample-spotify-refresh-token-1234567890";
    const c1 = encryptSecret(token, keyA);
    const c2 = encryptSecret(token, keyA);

    expect(c1).not.toBe(c2);
    expect(decryptSecret(c1, keyA)).toBe(token);
    expect(decryptSecret(c2, keyA)).toBe(token);
  });

  it("rejects decryption with wrong key or tampered ciphertext", () => {
    const enc = encryptSecret("top-secret-token", keyA);
    expect(() => decryptSecret(enc, keyB)).toThrow();

    const tampered = `${enc.slice(0, -2)}AA`;
    expect(() => decryptSecret(tampered, keyA)).toThrow();
  });

  it("signs and verifies HMAC-SHA256 session payloads", () => {
    const payload = { uid: "user-1", spid: "spotify-user", exp: 9999999999 };
    const signed = signPayload(payload, keyA);

    expect(verifySignedPayload<typeof payload>(signed, keyA)).toEqual(payload);
    expect(verifySignedPayload(signed, keyB)).toBeNull();
    expect(verifySignedPayload(`${signed}x`, keyA)).toBeNull();
  });
});
