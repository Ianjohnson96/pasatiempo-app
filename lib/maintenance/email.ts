import { copyFor, fill, type EmailCopy, type EmailCopyOverrides, type EmailKind } from "./email-copy";
import type { AlertEvent } from "./recipients";
import { clubDay, shortDate, stamp } from "./track";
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
  tint: "#f6f7f2",
};
const FONT = "Barlow,'Helvetica Neue',Helvetica,Arial,sans-serif";
// The app's semi-condensed cut for headings and job numbers, where the mail
// app loads web fonts (Apple Mail, iOS); elsewhere it falls back to Barlow or Helvetica.
const DISPLAY = "'Barlow Semi Condensed',Barlow,'Helvetica Neue',Helvetica,Arial,sans-serif";
const FONTS_CSS = "https://fonts.googleapis.com/css2?family=Barlow:wght@400;600;700&family=Barlow+Semi+Condensed:wght@600;700&display=swap";
/** The sheet's inner width: 560 less its padding. Photos are set to it. */
const INNER = 512;

export function esc(t: string): string {
  return t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export interface Email {
  subject: string;
  html: string;
  text: string;
}

type Tone = "urgent" | "new" | "working" | "waiting" | "done";
const TONE: Record<Tone, string> = { urgent: C.red, new: C.pine, working: C.palm, waiting: C.slate, done: C.muted };

/**
 * The job number as a plaque, like the app's tee-marker numbers: filled in
 * the colour of where the job stands, outlined once it's done. Rounded
 * corners fall back to square in Outlook, which still reads as a plaque.
 */
function plate(n: number, tone: Tone, size: number): string {
  const done = tone === "done";
  const bg = done ? "#ffffff" : TONE[tone];
  return `<span style="display:inline-block;font-family:${DISPLAY};font-size:${size}px;line-height:${size + 2}px;font-weight:700;color:${done ? C.muted : "#ffffff"};background:${bg};border:2px solid ${done ? C.line : bg};border-radius:6px;padding:${Math.round(size / 4)}px ${Math.round(size / 3)}px;mso-padding-alt:0">${n}</span>`;
}

function where(wo: Pick<WorkOrder, "areaName" | "itemName" | "spot">): string {
  return [wo.areaName, wo.itemName].filter(Boolean).join(", ") + (wo.spot ? ` (${wo.spot})` : "");
}

/** A job as a ticket: number, title, where, and one line on where it stands. */
function ticket(wo: WorkOrder, state: string, tone: Tone, url: string): string {
  const c = TONE[tone];
  const w = where(wo);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;background:#ffffff;border-top:1.5px solid ${C.pine};border-bottom:1px solid ${C.line};margin:4px 0 0">
<tr><td width="84" valign="top" style="padding:14px 0 14px 0">${plate(wo.number, tone, 22)}</td>
<td valign="top" style="padding:14px 0 14px 6px;font-family:${FONT}">
<a href="${url}" style="color:${C.ink};text-decoration:none;font-size:17px;line-height:23px;font-weight:600">${esc(wo.title)}</a>
${w ? `<div style="color:${C.muted};font-size:14px;line-height:20px;margin-top:2px">${esc(w)}</div>` : ""}
<div style="color:${c};font-size:14px;line-height:20px;font-weight:600;margin-top:6px">${esc(state)}</div>
</td></tr></table>`;
}

/**
 * The app's four-step track, as a segmented bar: Reported, Seen, Working on
 * it (or Waiting), Fixed. Bars rather than dots, because every mail client
 * draws a coloured table cell the same way.
 */
function track(wo: Pick<WorkOrder, "status" | "seenAt">): string {
  const seen = !!wo.seenAt || wo.status !== "open";
  const doing = wo.status === "in_progress" || wo.status === "on_hold";
  const done = wo.status === "done";
  const steps: { label: string; state: "done" | "now" | "todo"; color: string }[] = [
    { label: "Reported", state: "done", color: C.palm },
    { label: "Seen", state: seen ? "done" : "now", color: seen ? C.palm : C.sand },
    {
      label: wo.status === "on_hold" ? "Waiting" : "Working on it",
      state: done ? "done" : doing ? "now" : "todo",
      color: wo.status === "on_hold" ? C.slate : C.palm,
    },
    { label: "Fixed", state: done ? "done" : "todo", color: C.palm },
  ];
  const cells = steps
    .map((st, i) => {
      const bar = st.state === "todo" ? C.line : st.color;
      const text = st.state === "todo" ? C.muted : st.state === "now" ? st.color : C.ink;
      return `<td width="25%" valign="top" style="padding:0 ${i < 3 ? 4 : 0}px 0 0">
<div style="height:5px;line-height:5px;font-size:1px;background:${bar};border-radius:3px">&nbsp;</div>
<div style="font-family:${FONT};font-size:13px;line-height:17px;margin-top:7px;color:${text};font-weight:${st.state === "todo" ? 400 : 600}">${st.label}</div></td>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 14px"><tr>${cells}</tr></table>`;
}

/** A photo from the job, full width, linking to it. */
function photo(src: string, href: string, alt: string): string {
  return `<a href="${href}" style="display:block;margin:16px 0 0;text-decoration:none"><img src="${esc(src)}" width="${INNER}" alt="${esc(alt)}" style="display:block;width:100%;max-width:${INNER}px;height:auto;border:0;border-radius:8px;background:${C.ground}"></a>`;
}

function button(label: string, url: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 4px"><tr><td style="background:${C.palm};border-radius:999px">
<a href="${url}" style="display:inline-block;padding:13px 26px;font-family:${DISPLAY};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none">${esc(label)}</a>
</td></tr></table>`;
}

interface Layout {
  site: string;
  preheader: string;
  heading: string;
  /** Already-escaped HTML. */
  body: string;
  footer: string;
  /** Colours the heading: red for urgent. */
  tone?: Tone;
}

function layout(l: Layout): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(l.heading)}</title>
<link href="${FONTS_CSS.replace(/&/g, "&amp;")}" rel="stylesheet"></head>
<body style="margin:0;padding:0;background:${C.ground};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(l.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.ground}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:${C.pine};border-radius:12px 12px 0 0;padding:14px 20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="40" valign="middle"><img src="${l.site}/logo-mark.png" width="30" height="30" alt="" style="display:block;border:0;border-radius:50%;background:${C.cream}"></td>
<td valign="middle" style="font-family:${DISPLAY};font-size:19px;font-weight:700;color:${C.cream}">Fix Me</td>
<td valign="middle" align="right" style="font-family:${FONT};font-size:13px;color:#b9c2a8">Pasatiempo maintenance</td>
</tr></table></td></tr>
<tr><td style="background:#ffffff;border:1px solid ${C.line};border-top:0;border-radius:0 0 12px 12px;padding:26px 24px 24px;font-family:${FONT};color:${C.ink}">
<h1 style="margin:0 0 10px;font-family:${DISPLAY};font-size:27px;line-height:31px;font-weight:700;color:${l.tone ? TONE[l.tone] : C.ink}">${esc(l.heading)}</h1>
${l.body}
</td></tr>
<tr><td style="padding:16px 8px 0;font-family:${FONT};font-size:13px;line-height:19px;color:${C.muted}">${l.footer}</td></tr>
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
  /** Photos that came with the change (the report's, or the after photo on Mark done). */
  photos?: number;
  /** A signed link to the first of them, to show in the email. */
  photo?: string | null;
  /** The admins' wording from Settings → Emails, where they changed it. */
  copy?: EmailCopyOverrides | null;
}

/**
 * The email for an alert, or null where an event is push-only. Who gets it is
 * decided in ./recipients.ts.
 */
export function alertEmail(ev: AlertEvent, wo: WorkOrder, c: AlertCtx): Email | null {
  const url = `${c.site}/admin/fix-me/wo/${wo.number}`;
  // Why this person got it, then where to change it: every email says both.
  const foot = (why: string) =>
    `${esc(why)} Choose which alerts reach you in <a href="${c.site}/admin/fix-me/settings" style="color:${C.palm}">Fix Me settings</a>.`;
  // Reporters know Patrick as Patrick.
  const first = c.actor.split(" ")[0];
  const shot = (alt: string) => (c.photo ? photo(c.photo, url, alt) : "");
  const more = (n: number) => (n > 1 ? p(`${n - 1} more ${n === 2 ? "photo" : "photos"} on the job.`, `font-size:14px;color:${C.muted};margin:8px 0 0`) : "");
  const reason = (wo.holdReason ?? "Waiting").replace(/:.*/, "");
  const vars = {
    title: wo.title,
    number: wo.number,
    where: where(wo),
    reporter: c.reporter,
    actor: first,
    time: clock(wo.createdAt),
    needed: wo.dueOn ? `Needed by ${shortDate(wo.dueOn)}.` : "",
    reason,
    expected: wo.expectedOn ? `Expected ${shortDate(wo.expectedOn)}.` : "No date yet; you'll hear when it moves.",
  };
  // The admin-editable words for this email, filled in. Escaped where they're placed.
  const words = (kind: EmailKind): EmailCopy => {
    const w = copyFor(kind, c.copy);
    return {
      subject: fill(w.subject, vars),
      heading: fill(w.heading, vars),
      intro: fill(w.intro, vars),
      button: fill(w.button, vars),
      outro: fill(w.outro, vars),
    };
  };
  const outro = (w: EmailCopy) => (w.outro ? p(esc(w.outro), `font-size:14px;line-height:21px;color:${C.muted};margin:14px 0 0`) : "");
  const textOf = (w: EmailCopy, lines: (string | null | false | undefined)[]) =>
    [w.intro, ...lines, w.outro].filter(Boolean).join("\n") + `\n\n${w.button}: ${url}`;

  switch (ev.kind) {
    case "created": {
      const urgent = ev.priority === "urgent";
      const w = words(urgent ? "urgent" : "created");
      const body =
        p(esc(w.intro)) +
        ticket(wo, urgent ? "Urgent, not seen yet" : `${PRIORITY_LABEL[wo.priority]}, not seen yet`, urgent ? "urgent" : "new", url) +
        shot(`Photo from ${c.reporter}'s report`) +
        (c.photo ? more(c.photos ?? 1) : "") +
        (wo.details ? note("What they said", wo.details) : "") +
        (wo.timingNote ? note("Best time to work on it", wo.timingNote) : "") +
        button(w.button, url) +
        outro(w);
      return {
        subject: w.subject,
        html: layout({
          site: c.site,
          preheader: `${c.reporter}: ${wo.title}${wo.areaName ? `, ${wo.areaName}` : ""}`,
          heading: w.heading,
          tone: urgent ? "urgent" : undefined,
          body,
          footer: foot("You're getting this because new reports come to the maintenance team."),
        }),
        text: `${urgent ? "URGENT. " : ""}#${wo.number} ${wo.title}\n${where(wo)}\n` + textOf(w, [wo.details]),
      };
    }
    case "status": {
      if (ev.to === "done") {
        const w = words("fixed");
        // With an after photo, the default button says there's more to see.
        if (c.photos && !c.copy?.fixed?.button?.trim()) w.button = "See the job and photos";
        const body =
          p(esc(w.intro)) +
          track(wo) +
          ticket(wo, `Fixed ${stamp(wo.doneAt ?? new Date().toISOString())}`, "done", url) +
          (c.note ? note("What was done", c.note) : "") +
          (c.photo
            ? shot("The finished repair") + more(c.photos ?? 1)
            : c.photos
              ? p(`There's a photo of the finished repair on the job.`, "margin:14px 0 0")
              : "") +
          button(w.button, url) +
          outro(w);
        return {
          subject: w.subject,
          html: layout({
            site: c.site,
            preheader: c.note ? `What was done: ${c.note}` : w.intro,
            heading: w.heading,
            body,
            footer: foot("You're getting this because you reported or follow this job."),
          }),
          text:
            `#${wo.number} ${wo.title}\n` +
            textOf(w, [c.note && `What was done: ${c.note}`, c.photos ? "There's a photo of the finished repair on the job." : null]),
        };
      }
      if (ev.to === "on_hold") {
        const w = words("waiting");
        const raw = wo.holdReason?.includes(":") ? wo.holdReason.slice(wo.holdReason.indexOf(":") + 1).trim() : null;
        const detail = raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : null;
        const body =
          p(esc(w.intro)) +
          track(wo) +
          ticket(wo, `${reason}${wo.expectedOn ? `, expected ${shortDate(wo.expectedOn)}` : ""}`, "waiting", url) +
          (detail ? note("Detail", detail) : "") +
          button(w.button, url) +
          outro(w);
        return {
          subject: w.subject,
          html: layout({
            site: c.site,
            preheader: `${reason}. ${vars.expected}`,
            heading: w.heading,
            body,
            footer: foot("You're getting this because you reported or follow this job."),
          }),
          text: `#${wo.number} ${wo.title}: ${wo.holdReason ?? reason}\n` + textOf(w, []),
        };
      }
      if (ev.to === "open") {
        const w = words("stillBroken");
        const body =
          p(esc(w.intro)) +
          ticket(wo, "Reported still broken", "urgent", url) +
          (c.note ? note("What's still wrong", c.note) : "") +
          button(w.button, url) +
          outro(w);
        return {
          subject: w.subject,
          html: layout({
            site: c.site,
            preheader: c.note ?? w.intro,
            heading: w.heading,
            tone: "urgent",
            body,
            footer: foot("You're getting this because you're on the maintenance team."),
          }),
          text: `#${wo.number} ${wo.title}\n` + textOf(w, [c.note]),
        };
      }
      return null;
    }
    case "assigned": {
      const w = words("assigned");
      const body =
        p(esc(w.intro)) +
        ticket(
          wo,
          wo.priority === "urgent" ? "Urgent" : wo.dueOn ? `Needed by ${shortDate(wo.dueOn)}` : "New",
          wo.priority === "urgent" ? "urgent" : "new",
          url,
        ) +
        (wo.details ? note("What they said", wo.details) : "") +
        button(w.button, url) +
        outro(w);
      return {
        subject: w.subject,
        html: layout({ site: c.site, preheader: wo.title, heading: w.heading, body, footer: foot(`You're getting this because ${first} passed it to you.`) }),
        text: `#${wo.number} ${wo.title}\n` + textOf(w, []),
      };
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
  if (w.status === "done") return { text: w.doneAt ? `Fixed ${shortDate(clubDay(w.doneAt))}` : "Fixed", tone: "done" };
  if (w.status === "on_hold") {
    const r = (w.holdReason ?? "Waiting").replace(/:.*/, "");
    return {
      text: w.expectedOn ? `${r}, ${w.expectedOn < today ? "was expected" : "expected"} ${shortDate(w.expectedOn)}` : r,
      tone: w.priority === "urgent" ? "urgent" : "waiting",
    };
  }
  const late = !!w.dueOn && w.dueOn < today;
  const due = w.dueOn ? (late ? `, was needed ${shortDate(w.dueOn)}` : `, needed by ${shortDate(w.dueOn)}`) : "";
  // Late or urgent reads red, whatever stage it's at: that's what needs a look.
  const hot = late || w.priority === "urgent";
  if (w.status === "in_progress")
    return { text: `${w.assignee ? `${names(w.assignee)} is on it` : "Being worked on"}${due}`, tone: hot ? "urgent" : "working" };
  return { text: `${w.seenAt ? "Seen" : "Not seen yet"}${due}`, tone: hot ? "urgent" : "new" };
}

export function summaryEmail(
  parts: SummaryPart[],
  today: string,
  names: (e: string | null) => string,
  site: string,
  frequency: "daily" | "weekly",
  copy?: EmailCopyOverrides | null,
): Email {
  const count = parts.reduce((n, s) => n + s.jobs.length, 0);
  const sections = parts
    .map((sec) => {
      const rows = sec.jobs.length
        ? sec.jobs
            .slice(0, 25)
            .map((w) => {
              const l = summaryLine(w, names, today);
              const c = TONE[l.tone];
              return `<tr><td width="66" valign="top" style="padding:10px 0;border-top:1px solid ${C.line}">${plate(w.number, l.tone, 15)}</td>
<td valign="top" style="padding:10px 12px 10px 8px;border-top:1px solid ${C.line};font-family:${FONT}">
<a href="${site}/admin/fix-me/wo/${w.number}" style="color:${C.ink};text-decoration:none;font-size:15px;line-height:21px;font-weight:600">${esc(w.title)}</a>
<div style="font-size:13px;line-height:19px;color:${C.muted}">${esc(where(w))}${where(w) ? " &nbsp; " : ""}<span style="color:${c};font-weight:600">${esc(l.text)}</span></div></td></tr>`;
            })
            .join("") +
          (sec.jobs.length > 25
            ? `<tr><td colspan="2" style="padding:8px 10px;font-family:${FONT};font-size:13px;color:${C.muted}">And ${sec.jobs.length - 25} more in the app.</td></tr>`
            : "")
        : `<tr><td style="padding:8px 0;font-family:${FONT};font-size:14px;color:${C.muted}">None.</td></tr>`;
      return `<h2 style="margin:26px 0 8px;font-family:${DISPLAY};font-size:19px;font-weight:700;color:${C.ink}">${esc(sec.title)} <span style="font-weight:500;color:${C.muted};font-size:15px">${sec.jobs.length}</span></h2>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-bottom:1px solid ${C.line}">${rows}</table>`;
    })
    .join("");
  const date = frequency === "daily" ? shortDate(today) : `week to ${shortDate(today)}`;
  const wc = copyFor("summary", copy);
  const sv = { date, count, items: `${count} ${count === 1 ? "item" : "items"}` };
  const heading = fill(wc.heading, sv);
  // At a glance: the first four sections' counts, as on the app's home board.
  // Overdue and urgent counts go red when there are any.
  const glance = parts
    .slice(0, 4)
    .map((sec, i, all) => {
      const hot = sec.jobs.length > 0 && /overdue|urgent/i.test(sec.title);
      return `<td width="${Math.floor(100 / all.length)}%" valign="top" style="padding:12px 10px;border-left:${i ? `1px solid ${C.line}` : "0"};font-family:${FONT}">
<div style="font-family:${DISPLAY};font-size:28px;line-height:30px;font-weight:700;color:${hot ? C.red : C.ink}">${sec.jobs.length}</div>
<div style="font-size:12.5px;line-height:16px;color:${C.muted};margin-top:2px">${esc(sec.title)}</div></td>`;
    })
    .join("");
  const board = parts.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;background:${C.tint};border:1px solid ${C.line};border-radius:8px;margin:6px 0 4px"><tr>${glance}</tr></table>`
    : "";
  const outro = fill(wc.outro, sv);
  const body =
    p(count ? esc(fill(wc.intro, sv)) : `Nothing to report. Every job is done.`, `color:${C.muted}`) +
    (count ? board : "") +
    sections +
    button(fill(wc.button, sv), `${site}/admin/fix-me`) +
    (outro ? p(esc(outro), `font-size:14px;line-height:21px;color:${C.muted};margin:14px 0 0`) : "");
  return {
    subject: fill(wc.subject, sv),
    html: layout({
      site,
      preheader: parts.map((s) => `${s.title} ${s.jobs.length}`).join(", "),
      heading,
      body,
      footer: `You're getting the ${frequency} Fix Me summary. Change what it includes, when it comes or who gets it in <a href="${site}/admin/fix-me/settings" style="color:${C.palm}">Fix Me settings</a>.`,
    }),
    text:
      parts
        .map(
          (s) =>
            `${s.title} (${s.jobs.length})\n` +
            s.jobs
              .slice(0, 25)
              .map((w) => `  #${w.number} ${w.title}: ${summaryLine(w, names, today).text}`)
              .join("\n"),
        )
        .join("\n\n") + `\n\n${site}/admin/fix-me`,
  };
}
