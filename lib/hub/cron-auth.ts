import { timingSafeEqual } from "node:crypto";

/**
 * Is this request from Vercel Cron? It sends `Authorization: Bearer $CRON_SECRET`.
 * Without the secret set, nobody is let in (fails closed). Compared in constant time.
 */
export function cronAuthorised(header: string | null, secret: string | undefined = process.env.CRON_SECRET): boolean {
  if (!secret || !header) return false;
  const got = Buffer.from(header);
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}
