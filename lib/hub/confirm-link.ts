import type { EmailOtpType } from "@supabase/supabase-js";
import { safeNext } from "./next";

// The emailed sign-in links (Club Hub reset, invite and sign-in links; the
// Lesson Book's password link) work once. Mail scanners such as Microsoft 365
// Safe Links open every link in an email before the person does, so a link
// that signed in on opening was spent by the scanner. The links now open a
// page with a button, and only pressing it uses the link: scanners open
// links, they don't submit forms. This module reads a link's parameters and
// says where the person goes afterwards.

type Param = string | string[] | undefined | null;

export type ConfirmLink =
  | { kind: "otp"; tokenHash: string; type: EmailOtpType }
  | { kind: "code"; code: string };

const OTP_TYPES: readonly EmailOtpType[] = ["recovery", "invite", "magiclink", "email"];
const MIN_TOKEN = 8;
const MAX_TOKEN = 200;

const first = (p: Param): string | undefined => (Array.isArray(p) ? p[0] : (p ?? undefined));
const plausible = (s: string | undefined): s is string => !!s && s.length >= MIN_TOKEN && s.length <= MAX_TOKEN;

/** A Club Hub link's parameters, or null when they can't be a real link. */
export function parseConfirmParams(params: { token_hash?: Param; type?: Param; code?: Param }): ConfirmLink | null {
  const tokenHash = first(params.token_hash);
  const type = first(params.type);
  if (tokenHash !== undefined || type !== undefined) {
    if (!plausible(tokenHash) || !OTP_TYPES.includes(type as EmailOtpType)) return null;
    return { kind: "otp", tokenHash, type: type as EmailOtpType };
  }
  const code = first(params.code);
  return plausible(code) ? { kind: "code", code } : null;
}

/** Where a Club Hub link sends the person once it has been used (or failed). */
export function confirmDestination(a: { ok: boolean; next: string | null | undefined; type: EmailOtpType | null }): string {
  if (!a.ok) return "/login?reset=expired";
  const next = safeNext(a.next) ?? "/account/password";
  if (next !== "/account/password") return next;
  return `/account/password?reset=${a.type === "invite" ? "invite" : "1"}`;
}

/** The Lesson Book's password link: recovery only, with a plausible token. */
export function isLessonRecoveryLink(type: Param, tokenHash: Param): boolean {
  return first(type) === "recovery" && plausible(first(tokenHash));
}
