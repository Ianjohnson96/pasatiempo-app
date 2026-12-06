// What a sign-up may carry. The sign-up form is public, so whatever reaches
// the server is cleaned here before it is stored or emailed: plain strings of
// sensible length, guests within the event's rules, and not too many sign-ups
// from one address at once.

export const NAME_MAX = 120;
export const PHONE_MAX = 40;

/** A string from untrusted input, trimmed and cut to `max` characters. */
export function cleanText(raw: unknown, max: number): string {
  return String(raw ?? "").trim().slice(0, max);
}

/** Guest names: strings only, trimmed, no blanks, at most one per guest. */
export function cleanGuestNames(raw: unknown, partySize: number): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((g) => cleanText(g, NAME_MAX))
    .filter(Boolean)
    .slice(0, Math.max(0, partySize - 1));
}

/** Why this party size isn't allowed for the event, or null if it is. */
export function guestProblem(ev: { allowGuests?: boolean; maxGuests?: number | null }, partySize: number): string | null {
  if (ev.allowGuests === false && partySize > 1) return "Guests aren't allowed for this event.";
  if (ev.maxGuests != null && partySize - 1 > ev.maxGuests) return `You can bring at most ${ev.maxGuests} guest(s).`;
  return null;
}

/**
 * Sign-ups from one email address in the last hour, across all events. Each
 * one emails that address, so without a limit the form could be used to flood
 * someone's inbox from the club's address.
 */
export const SIGNUPS_PER_EMAIL_PER_HOUR = 8;

export function tooManySignups(recentForEmail: number): boolean {
  return recentForEmail >= SIGNUPS_PER_EMAIL_PER_HOUR;
}
