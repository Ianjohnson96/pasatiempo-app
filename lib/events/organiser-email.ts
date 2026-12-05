// The organisers' alerts for an event: an email when someone signs up,
// changes their registration or cancels. Which of the three go, and to whom,
// is the event's own setting (theme.notify, set in the editor's Email section
// or on the Manage page). Pure: builds the message; actions.ts sends it.
import type { Mail } from "../mail";
import { formatSlot } from "./format";
import type { OrganiserNotify } from "./theme";
import type { EventRec, Registration } from "./types";

export type AlertKind = "signup" | "change" | "cancel";

export const ALERT_LABEL: Record<AlertKind, string> = {
  signup: "Someone signs up",
  change: "Someone changes their registration",
  cancel: "Someone cancels",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Who the alerts go to: the addresses set on the event, or else its contact. */
export function alertRecipients(ev: Pick<EventRec, "theme" | "contactEmail">, fallback: string): string[] {
  const set = ev.theme?.notify?.to?.filter((e) => EMAIL_RE.test(e)) ?? [];
  if (set.length) return set;
  const c = ev.contactEmail?.trim().toLowerCase() || fallback;
  return EMAIL_RE.test(c) ? [c] : [];
}

/** Whether this event sends this alert at all. Off unless the organisers turned it on. */
export function alertOn(n: OrganiserNotify | undefined, kind: AlertKind): boolean {
  return !!n?.[kind];
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

type RegFacts = Pick<Registration, "name" | "email" | "phone" | "partySize" | "guestNames" | "slotIds" | "players" | "status">;

/** The lines that describe a registration, in the order an organiser reads them. */
export function regLines(ev: Pick<EventRec, "slots">, r: RegFacts): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  if (r.players?.length) {
    lines.push({ label: "Team", value: r.players.map((p) => `${p.name} (${p.role === "member" ? "member" : "guest"})`).join(", ") });
    lines.push({
      label: "Email",
      value: r.players
        .map((p) => p.email)
        .filter(Boolean)
        .join(", "),
    });
  } else {
    lines.push({ label: "Name", value: r.name });
    lines.push({ label: "Email", value: r.email });
    if (r.partySize > 1)
      lines.push({ label: "Party", value: `${r.partySize}${r.guestNames.length ? `: ${r.name}, ${r.guestNames.filter(Boolean).join(", ")}` : ""}` });
  }
  if (r.phone) lines.push({ label: "Phone", value: r.phone });
  const slots = r.slotIds.map((id) => ev.slots.find((s) => s.id === id)).filter((s) => !!s);
  if (slots.length) lines.push({ label: slots.length === 1 ? "Date" : "Dates", value: slots.map((s) => formatSlot(s)).join("; ") });
  if (r.status === "waitlist") lines.push({ label: "Status", value: "On the waitlist" });
  return lines;
}

export function organiserAlert(
  ev: Pick<EventRec, "title" | "slots">,
  r: RegFacts,
  kind: AlertKind,
  rosterUrl: string,
  count?: { confirmed: number; capacity: number | null },
): Omit<Mail, "to"> {
  const who = r.players?.length ? r.players.map((p) => p.name).join(" & ") : r.name;
  const verb = {
    signup: r.status === "waitlist" ? "joined the waitlist for" : "signed up for",
    change: "changed their registration for",
    cancel: "cancelled for",
  }[kind];
  const what = { signup: r.status === "waitlist" ? "joined the waitlist" : "signed up", change: "made a change", cancel: "cancelled" }[kind];
  const subject = `${ev.title}: ${who} ${what}`;
  const heading = `${who} ${verb} ${ev.title}`;
  const lines = regLines(ev, r);
  const tally = count ? `${count.confirmed}${count.capacity ? ` of ${count.capacity}` : ""} signed up now.` : "";
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f5f1e6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f1e6"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e3ddcc;border-radius:12px">
<tr><td style="padding:24px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1d2a20">
<p style="margin:0 0 6px;font-size:13px;color:#6b6b5e">Event Planner</p>
<h1 style="margin:0 0 14px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:29px;font-weight:700">${esc(heading)}</h1>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1.5px solid #1f3a2b">${lines
    .map(
      (l) =>
        `<tr><td width="96" valign="top" style="padding:9px 0;border-bottom:1px solid #ece6d6;font-size:14px;color:#6b6b5e">${esc(l.label)}</td><td valign="top" style="padding:9px 0;border-bottom:1px solid #ece6d6;font-size:15px">${esc(l.value)}</td></tr>`,
    )
    .join("")}</table>
${tally ? `<p style="margin:14px 0 0;font-size:15px">${esc(tally)}</p>` : ""}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0 0"><tr><td style="background:#1f3a2b;border-radius:999px"><a href="${esc(rosterUrl)}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none">Open the roster</a></td></tr></table>
</td></tr></table>
<p style="margin:14px 0 0;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:18px;color:#6b6b5e">You're getting this because you're set to hear about sign-ups for ${esc(ev.title)}. Change it in the event's email settings.</p>
</td></tr></table></body></html>`;
  const text = [heading, "", ...lines.map((l) => `${l.label}: ${l.value}`), ...(tally ? ["", tally] : []), "", `Open the roster: ${rosterUrl}`].join("\n");
  return { subject, html, text };
}
