// Sign-in links for People & access. Pure helpers, kept out of the "use server"
// actions file so they can be tested.
//
// A link lands on app/auth/confirm/page.tsx, whose Continue button verifies the token hash,
// signs the person in and sends them to /account/password to choose a
// password. "invite" is for someone with no sign-in yet (Supabase creates the
// user when the link is generated); "recovery" is for someone who already has
// one (e.g. they forgot their password).

export type LinkType = "invite" | "recovery";

/** Which kind of link someone gets: an invite if they have no sign-in yet, a reset if they do. */
export const linkTypeFor = (hasLogin: boolean): LinkType => (hasLogin ? "recovery" : "invite");

/** Where a sign-in should land after the token is checked. */
export const AFTER_SIGN_IN = "/account/password";

/** The landing address for Supabase's own invite email (inviteUserByEmail's redirectTo). */
export function confirmRedirect(origin: string): string {
  return `${origin.replace(/\/+$/, "")}/auth/confirm?next=${AFTER_SIGN_IN}`;
}

/** The link to copy and send: verified by /auth/confirm on any device. */
export function confirmLink(origin: string, tokenHash: string, type: LinkType): string {
  const q = new URLSearchParams({ token_hash: tokenHash, type, next: AFTER_SIGN_IN });
  return `${origin.replace(/\/+$/, "")}/auth/confirm?${q.toString()}`;
}
