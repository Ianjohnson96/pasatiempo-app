import type { AlertEvent } from "./recipients";
import { shortDate, stamp } from "./track";
import { PRIORITY_LABEL, type WorkOrder } from "./types";

// Every Fix Me email, built in one place so they all look like the app: the
// pine bar with the club's mark, the job set as a work ticket (number in the
// colour of where it stands), one plain sentence on what happened, and one
// button. Table layout and inline styles, because that's what email clients
// render; plain-text versions alongside. Pure, so it's tested (email.test.ts).

const C = {
  pine: "#1e2916",
  palm: "#546434",
  sand: "#a8814f",
  red: "#b41c14",
  slate: "#4f5b6b",
  ground: "#eceee7",
  ink: "#1b2114",
  muted: "#5d6555",
  line: "#d9ddd0",
  cream: "#f5f0e2",
};
const FONT = "Barlow,'Helvetica Neue',Helvetica,Arial,sans-serif";

export function esc(t: string): string {
  return t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export interface Email {
  subject: string;
  html: string;
  text: string;
}

type Tone = "urgent" | "new" | "working" | "waiting" | "done";
const TONE: Record<Tone, string> = { urgent: C.red, new: C.sand, working: C.palm, waiting: C.slate, done: C.muted };

function where(wo: Pick<WorkOrder, "areaName" | "itemName" | "spot">): string {
  return [wo.areaName, wo.itemName].filter(Boolean).join(", ") + (wo.spot ? ` (${wo.spot})` : "");
}

/** A job as a ticket: number, title, where, and one line on where it stands. */
function ticket(wo: WorkOrder, state: string, tone: Tone, url: string): string {
  const c = TONE[tone];
  const w = where(wo);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#ffffff;border:1px solid ${C.line};border-left:4px solid ${c};border-radius:6px">
<tr><td width="64" valign="top" style="padding:14px 0 14px 14px;font-family:${FONT};font-size:22px;line-height:26px;font-weight:700;color:${c}">${wo.number}</td>
<td valign="top" style="padding:14px 16px 14px 10px;font-family:${FONT}">
<a href="${url}" style="color:${C.ink};text-decoration:none;font-size:17px;line-height:23px;font-weight:600">${esc(wo.title)}</a>
${w ? `<div style="color:${C.muted};font-size:14px;line-height:20px;margin-top:2px">${esc(w)}</div>` : ""}
<div style="color:${c};font-size:14px;line-height:20px;font-weight:600;margin-top:6px">${esc(state)}</div>
</td></tr></table>`;
}

function button(label: string, url: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 4px"><tr><td style="background:${C.palm};border-radius:8px">
<a href="${url}" style="display:inline-block;padding:13px 22px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none">${esc(label)}</a>
</td></tr></table>`;
}

interface Layout {
  site: string;
  preheader: string;
  heading: string;
  /** Already-escaped HTML. */
  body: string;
  footer: string;
}

function layout(l: Layout): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(l.heading)}</title></head>
<body style="margin:0;padding:0;background:${C.ground}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(l.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.ground}"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:${C.pine};border-radius:10px 10px 0 0;padding:12px 18px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td valign="middle" style="padding-right:10px"><img src="${l.site}/logo-mark.png" width="30" height="30" alt="" style="display:block;border:0;border-radius:50%;background:${C.cream}"></td>
<td valign="middle" style="font-family:${FONT};font-size:18px;font-weight:700;color:${C.cream}">Fix Me</td>
<td valign="middle" style="font-family:${FONT};font-size:13px;color:#b9c2a8;padding-left:10px">Pasatiempo maintenance</td>
</tr></table></td></tr>
<tr><td style="background:${C.ground};padding:22px 4px 8px;font-family:${FONT};color:${C.ink}">
<h1 style="margin:0 0 8px;font-family:${FONT};font-size:24px;line-height:29px;font-weight:700;color:${C.ink}">${esc(l.heading)}</h1>
${l.body}
</td></tr>
<tr><td style="padding:18px 4px 0;border-top:1px solid ${C.line};font-family:${FONT};font-size:13px;line-height:19px;color:${C.muted}">${l.footer}</td></tr>
</table></td></tr></table></body></html>`;
}

/** "7:10 AM on Fri, Dec 5", in club time. */
function clock(iso: string): string {
  const d = new Date(iso);
  const t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });
  return `${t} on ${shortDate(d.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }))}`;
}

const p = (html: string, extra = "") => `<p style="margin:0 0 14px;font-size:16px;line-height:24px;${extra}">${html}</p>`;

function note(label: string, body: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0 0"><tr><td style="border-left:3px solid ${C.line};padding:2px 0 2px 12px;font-family:${FONT};font-size:15px;line-height:22px;color:${C.ink}">
<div style="color:${C.muted};font-size:13px">${esc(label)}</div>${esc(body)}</td></tr></table>`;
}

export interface AlertCtx {
  site: string;
  /** Who made the change, as a name. */
  actor: string;
  /** The reporter's name, for the team's emails. */
  reporter: string;
  /** What they wrote with it: the done note, the reason, "what's still wrong". */
  note?: string | null;
  /** Photos that came with the change (the after photo on Mark done). */
  photos?: number;
}

/**
 * The email for an alert, or null where an event is push-only. Who gets it is
 * decided in ./recipients.ts.
 */
export function alertEmail(ev: AlertEvent, wo: WorkOrder, c: AlertCtx): Email | null {
  const url = `${c.site}/admin/fix-me/wo/${wo.number}`;
  const prefs = `You get this from Fix Me at Pasatiempo. Choose which alerts reach you in <a href="${c.site}/admin/fix-me/settings" style="color:${C.palm}">Fix Me settings</a>.`;
  const t = (s: string) => `${s} (#${wo.number})`;
  switch (ev.kind) {
    case "created": {
      const urgent = ev.priority === "urgent";
      const when = wo.dueOn ? `Needed by ${shortDate(wo.dueOn)}.` : "";
      const body =
        p(`${esc(c.reporter)} reported this at ${esc(clock(wo.createdAt))}. ${esc(when)}`) +
        ticket(wo, urgent ? "Urgent, not seen yet" : `${PRIORITY_LABEL[wo.priority]}, not seen yet`, urgent ? "urgent" : "new", url) +
        (wo.details ? note("What they said", wo.details) : "") +
        (wo.timingNote ? note("Best time to work on it", wo.timingNote) : "") +
        button(`Open job ${wo.number}`, url);
      return {
        subject: urgent ? `Urgent: ${t(wo.title)}` : `New job: ${t(wo.title)}`,
        html: layout({ site: c.site, preheader: `${c.reporter}: ${wo.title}${wo.areaName ? `, ${wo.areaName}` : ""}`, heading: urgent ? "Urgent job reported" : "New job reported", body, footer: prefs }),
        text: `${urgent ? "URGENT. " : ""}${c.reporter} reported #${wo.number}: ${wo.title}\n${where(wo)}\n${wo.details ?? ""}\n\nOpen it: ${url}`,
      };
    }
    case "status": {
      if (ev.to === "done") {
        const body =
          p(`${esc(c.actor)} marked your report fixed.`) +
          ticket(wo, `Fixed ${stamp(wo.doneAt ?? new Date().toISOString())}`, "done", url) +
          (c.note ? note("What was done", c.note) : "") +
          (c.photos ? p(`${c.photos === 1 ? "There's a photo" : `There are ${c.photos} photos`} of the finished repair on the job.`) : "") +
          button(c.photos ? "See the photo" : "See the job", url) +
          p(`Still not right? Open the job and add an update saying what's wrong. The maintenance team sees it.`, `font-size:14px;line-height:21px;color:${C.muted};margin-top:12px`);
        return {
          subject: `Fixed: ${t(wo.title)}`,
          html: layout({ site: c.site, preheader: c.note ? `What was done: ${c.note}` : `${c.actor} marked it fixed.`, heading: "It's fixed", body, footer: prefs }),
          text: `${c.actor} marked #${wo.number} fixed: ${wo.title}\n${c.note ? `What was done: ${c.note}\n` : ""}${c.photos ? "There's a photo of the finished repair on the job.\n" : ""}\nStill not right? Open the job and add an update: ${url}`,
        };
      }
      if (ev.to === "on_hold") {
        const reason = (wo.holdReason ?? "Waiting").replace(/:.*/, "");
        const detail = wo.holdReason?.includes(":") ? wo.holdReason.slice(wo.holdReason.indexOf(":") + 1).trim() : null;
        const expected = wo.expectedOn ? `Expected ${shortDate(wo.expectedOn)}.` : "No date yet; you'll hear when it moves.";
        const body =
          p(`${esc(c.actor)} has your report in hand but is waiting on something before it can be finished. ${esc(expected)}`) +
          ticket(wo, `${reason}${wo.expectedOn ? `, expected ${shortDate(wo.expectedOn)}` : ""}`, "waiting", url) +
          (detail ? note("Detail", detail) : "") +
          button("See the job", url);
        return {
          subject: `${reason}: ${t(wo.title)}`,
          html: layout({ site: c.site, preheader: `${reason}. ${expected}`, heading: reason, body, footer: prefs }),
          text: `#${wo.number} ${wo.title} is waiting: ${wo.holdReason ?? reason}. ${expected}\n\n${url}`,
        };
      }
      if (ev.to === "open") {
        const body =
          p(`${esc(c.actor)} says this still isn't fixed, so it's back with the team as New.`) +
          ticket(wo, "Reported still broken", "urgent", url) +
          (c.note ? note("What's still wrong", c.note) : "") +
          button(`Open job ${wo.number}`, url);
        return {
          subject: `Still broken: ${t(wo.title)}`,
          html: layout({ site: c.site, preheader: c.note ?? `${c.actor} reopened it.`, heading: "Reported still broken", body, footer: prefs }),
          text: `${c.actor} says #${wo.number} is still broken: ${wo.title}\n${c.note ?? ""}\n\n${url}`,
        };
      }
      return null;
    }
    case "assigned": {
      const body = p(`${esc(c.actor)} passed this job to you.`) + ticket(wo, "New", "new", url) + button(`Open job ${wo.number}`, url);
      return { subject: `For you: ${t(wo.title)}`, html: layout({ site: c.site, preheader: wo.title, heading: "A job for you", body, footer: prefs }), text: `${c.actor} passed #${wo.number} to you: ${wo.title}\n\n${url}` };
    }
    default:
      return null;
  }
}

// ---- The summary --------------------------------------------------------------

export interface SummaryPart {
  title: string;
  jobs: WorkOrder[];
}

function summaryLine(w: WorkOrder, names: (e: string | null) => string, today: string): { text: string; tone: Tone } {
  if (w.status === "done") return { text: w.doneAt ? `Fixed ${shortDate(w.doneAt.slice(0, 10))}` : "Fixed", tone: "done" };
  if (w.status === "on_hold") {
    const r = (w.holdReason ?? "Waiting").replace(/:.*/, "");
    return { text: w.expectedOn ? `${r}, ${w.expectedOn < today ? "was expected" : "expected"} ${shortDate(w.expectedOn)}` : r, tone: w.priority === "urgent" ? "urgent" : "waiting" };
  }
  const due = w.dueOn ? (w.dueOn < today ? `, was needed ${shortDate(w.dueOn)}` : `, needed by ${shortDate(w.dueOn)}`) : "";
  if (w.status === "in_progress") return { text: `${w.assignee ? `${names(w.assignee)} is on it` : "Being worked on"}${due}`, tone: w.priority === "urgent" ? "urgent" : "working" };
  return { text: `${w.seenAt ? "Seen" : "Not seen yet"}${due}`, tone: w.priority === "urgent" ? "urgent" : "new" };
}

export function summaryEmail(parts: SummaryPart[], today: string, names: (e: string | null) => string, site: string, frequency: "daily" | "weekly"): Email {
  const count = parts.reduce((n, s) => n + s.jobs.length, 0);
  const sections = parts
    .map((sec) => {
      const rows = sec.jobs.length
        ? sec.jobs
            .slice(0, 25)
            .map((w) => {
              const l = summaryLine(w, names, today);
              const c = TONE[l.tone];
              return `<tr><td width="56" valign="top" style="padding:10px 0 10px 10px;border-left:4px solid ${c};border-top:1px solid ${C.line};font-family:${FONT};font-size:16px;font-weight:700;color:${c}">${w.number}</td>
<td valign="top" style="padding:10px 12px 10px 8px;border-top:1px solid ${C.line};font-family:${FONT}">
<a href="${site}/admin/fix-me/wo/${w.number}" style="color:${C.ink};text-decoration:none;font-size:15px;line-height:21px;font-weight:600">${esc(w.title)}</a>
<div style="font-size:13px;line-height:19px;color:${C.muted}">${esc(where(w))}${where(w) ? " &nbsp; " : ""}<span style="color:${c};font-weight:600">${esc(l.text)}</span></div></td></tr>`;
            })
            .join("") + (sec.jobs.length > 25 ? `<tr><td colspan="2" style="padding:8px 10px;font-family:${FONT};font-size:13px;color:${C.muted}">And ${sec.jobs.length - 25} more in the app.</td></tr>` : "")
        : `<tr><td style="padding:8px 0;font-family:${FONT};font-size:14px;color:${C.muted}">None.</td></tr>`;
      return `<h2 style="margin:24px 0 8px;font-family:${FONT};font-size:18px;font-weight:600;color:${C.ink}">${esc(sec.title)} <span style="font-weight:500;color:${C.muted};font-size:15px">${sec.jobs.length}</span></h2>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#ffffff;border:1px solid ${C.line};border-top:0;border-radius:6px">${rows}</table>`;
    })
    .join("");
  const heading = frequency === "daily" ? `Fix Me, ${shortDate(today)}` : `Fix Me, week to ${shortDate(today)}`;
  const body = p(count ? `Here's where the property's jobs stand.` : `Nothing to report. Every job is done.`, `color:${C.muted}`) + sections + button("Open Fix Me", `${site}/admin/fix-me`);
  return {
    subject: `${heading}: ${count} ${count === 1 ? "item" : "items"}`,
    html: layout({ site, preheader: parts.map((s) => `${s.title} ${s.jobs.length}`).join(", "), heading, body, footer: `Change what this includes, or when it comes, in <a href="${site}/admin/fix-me/settings" style="color:${C.palm}">Fix Me settings</a>.` }),
    text: parts.map((s) => `${s.title} (${s.jobs.length})\n` + s.jobs.slice(0, 25).map((w) => `  #${w.number} ${w.title}: ${summaryLine(w, names, today).text}`).join("\n")).join("\n\n") + `\n\n${site}/admin/fix-me`,
  };
}
