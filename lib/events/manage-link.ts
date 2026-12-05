// Private "manage your entry" links. The token is `${regId}.${signature}`,
// the signature an HMAC-SHA256 of the id under a server-only secret, so a link
// can be checked without a database lookup and cannot be guessed or edited.
// Pure: no Next or Supabase imports; the secret is always passed in.

import { createHmac, timingSafeEqual } from "node:crypto";

const sign = (regId: string, secret: string) =>
  createHmac("sha256", secret).update(regId).digest("base64url");

export function signManageToken(regId: string, secret: string): string {
  if (!secret) throw new Error("A manage-link secret is required.");
  return `${regId}.${sign(regId, secret)}`;
}

/** The registration id the token was signed for, or null if it is not genuine. */
export function verifyManageToken(token: string, secret: string): string | null {
  if (!secret || typeof token !== "string") return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0 || dot === token.length - 1) return null;
  const regId = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(regId, secret));
  if (given.length !== expected.length) return null;
  return timingSafeEqual(given, expected) ? regId : null;
}

export function manageUrl(origin: string, slug: string, regId: string, secret: string): string {
  return `${origin}/events/e/${slug}/manage?t=${signManageToken(regId, secret)}`;
}
