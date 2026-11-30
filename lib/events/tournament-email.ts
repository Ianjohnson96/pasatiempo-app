// Builds one confirmation email per player on a tournament team (a pair or a
// foursome). Pure: sending is
// done elsewhere; the look is email-layout.ts. Each email carries only the
// recipient's own personal details (never the partner's email or GHIN).

import type { Mail } from "../mail";
import { renderEmail } from "./email-layout";
import { formatWhen } from "./format";
import { pageSettings } from "./page-settings";
import { answerRows, closingParts, greetingFor, preheaderFor } from "./registration-email";
import type { Answers, EventRec, Player } from "./types";

/** "A & B", or "A, B, C & D". */
function teamName(players: Player[]): string {
  const names = players.map((p) => p.name);
  return names.length <= 2
    ? names.join(" & ")
    : `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

function buildOne(
  event: EventRec,
  recipient: Player,
  players: Player[],
  teamAnswers: Answers,
  status: "confirmed" | "waitlist",
  pageUrl: string | null,
): Mail {
  const words = pageSettings(event).email;
  const waitlist = status === "waitlist";
  const when = event.startsAt ? formatWhen(event.startsAt, event.endsAt) : undefined;
  const details = [
    ...(when ? [{ label: "When", lines: [when] }] : []),
    ...(event.location ? [{ label: "Where", lines: [event.location] }] : []),
    { label: "Team", lines: [teamName(players)] },
  ];
  const yours = [
    ...(recipient.ghin.trim() ? [{ label: "Your GHIN #", value: recipient.ghin.trim() }] : []),
    ...answerRows(
      event.customFields.filter((f) => f.scope === "player"),
      recipient.answers,
    ),
  ];
  const team = answerRows(
    event.customFields.filter((f) => f.scope === "team"),
    teamAnswers,
  );

  return renderEmail({
    to: recipient.email,
    subject: waitlist
      ? `${event.title}: you're on the waitlist`
      : (words.subject ?? `${event.title}: your team entry`),
    preheader: preheaderFor(event, when),
    status,
    greeting: greetingFor(recipient.name),
    heading: event.title,
    intro: waitlist
      ? "Your team is on the waitlist; we'll be in touch if a spot opens."
      : (words.intro ?? "Your team is confirmed."),
    details,
    note: recipient !== players[0] ? `${players[0].name} entered this team for you.` : undefined,
    sections: [
      { title: "Your details", rows: yours },
      { title: "Team answers", rows: team },
    ],
    ...closingParts(event, status, pageUrl, "change or withdraw"),
  });
}

export function teamEmails(
  event: EventRec,
  players: Player[],
  teamAnswers: Answers,
  status: "confirmed" | "waitlist",
  pageUrl: string | null = null,
): Mail[] {
  // the entering member first; players are stored in seat order
  return players.map((p) => buildOne(event, p, players, teamAnswers, status, pageUrl));
}
