// The Lesson Book runs on its own Supabase session, separate from the Club Hub.
// Pure helpers here (no server imports) so they can be tested and used anywhere.

/** Cookie holding the Lesson Book's Supabase session (the hub uses its own). */
export const LESSON_COOKIE = "sb-lessons-auth";

const norm = (s: string) => s.trim().toLowerCase();

/**
 * True when what was typed on the Lesson Book sign-in is the owner's address
 * (case and surrounding spaces ignored). False when no owner is configured.
 */
export function isLessonOwnerEmail(typed: string, ownerEmail: string | undefined): boolean {
  if (!ownerEmail || !norm(ownerEmail)) return false;
  return norm(typed) === norm(ownerEmail);
}

/**
 * The address of the Lesson Book's own login: the owner's address with
 * "+lessons" added to the local part (ian@x.com -> ian+lessons@x.com). Mail to
 * it still reaches the owner's inbox, but it is a different Auth user.
 */
export function lessonAlias(email: string): string {
  const e = norm(email);
  const at = e.lastIndexOf("@");
  if (at < 1 || at === e.length - 1) throw new Error("Not an email address.");
  return `${e.slice(0, at)}+lessons${e.slice(at)}`;
}
