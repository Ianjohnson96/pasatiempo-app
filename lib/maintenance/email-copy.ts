// The words in Fix Me's emails, which admins can change in Settings → Emails.
// Each email has the same few parts (subject, heading, opening line, button,
// closing line); the layout around them (the ticket, the track, the photo,
// the footer) stays fixed so an edit can't break an email. Words can carry
// fill-ins like {reporter} or {title}, swapped for the job's details when it
// sends. A blank part means "use the default". Pure, so it's tested
// (email-copy.test.ts) and the settings screen can preview edits as you type.

export const EMAIL_KINDS = ["urgent", "created", "assigned", "waiting", "fixed", "stillBroken", "summary"] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];
/**
 * The ones that go out today, in the order the settings screen lists them.
 * A normal (not urgent) report is a phone alert only, and "Still broken" needs
 * a reporter to reopen a job, which round 3 took away; both keep their
 * default words in case that changes.
 */
export const EDITABLE: readonly EmailKind[] = ["urgent", "waiting", "fixed", "assigned", "summary"];

export const COPY_PARTS = ["subject", "heading", "intro", "button", "outro"] as const;
export type CopyPart = (typeof COPY_PARTS)[number];
export type EmailCopy = Record<CopyPart, string>;
/** What's saved: only the parts an admin changed. */
export type EmailCopyOverrides = Partial<Record<EmailKind, Partial<EmailCopy>>>;

export const PART_LABEL: Record<CopyPart, string> = {
  subject: "Subject",
  heading: "Heading",
  intro: "Opening line",
  button: "Button",
  outro: "Closing line",
};

export const PART_MAX: Record<CopyPart, number> = { subject: 150, heading: 80, intro: 500, button: 40, outro: 500 };

/** Every fill-in, and what it becomes. */
export const FILL_INS: Record<string, string> = {
  title: "What's wrong, as reported",
  number: "The job number, like 1042",
  where: "Where, like “Kitchen, Hoshizaki ice machine”",
  reporter: "Who reported it",
  actor: "Who did it (first name): marked it fixed, passed it on…",
  time: "When it was reported, like “7:10 AM on Sat, Dec 5”",
  needed: "“Needed by Sat, Dec 5.”, or nothing if no date",
  reason: "What it's waiting on, like “Getting parts”",
  expected: "“Expected Wed, Dec 9.”, or that there's no date yet",
  date: "The summary's date, like “Sat, Dec 5”",
  count: "How many jobs the summary lists",
  items: "The same as “2 items” or “1 item”",
};

export interface KindInfo {
  label: string;
  /** Who gets it and when, for the settings screen. */
  when: string;
  fills: string[];
  defaults: EmailCopy;
}

const JOB = ["title", "number", "where"];

export const EMAILS: Record<EmailKind, KindInfo> = {
  urgent: {
    label: "Urgent report",
    when: "To Patrick, his assistant and the admins, the moment someone reports an urgent job.",
    fills: [...JOB, "reporter", "time", "needed"],
    defaults: {
      subject: "Urgent: {title} (#{number})",
      heading: "Urgent job reported",
      intro: "{reporter} reported this at {time}. {needed}",
      button: "Open job {number}",
      outro: "",
    },
  },
  created: {
    label: "New report",
    when: "Not sent today: reports that aren't urgent go out as phone alerts.",
    fills: [...JOB, "reporter", "time", "needed"],
    defaults: {
      subject: "New job: {title} (#{number})",
      heading: "New job reported",
      intro: "{reporter} reported this at {time}. {needed}",
      button: "Open job {number}",
      outro: "",
    },
  },
  assigned: {
    label: "Job handed to a tech",
    when: "To Patrick or his assistant when an admin, or the other tech, hands them a job.",
    fills: [...JOB, "actor", "reporter"],
    defaults: {
      subject: "For you: {title} (#{number})",
      heading: "A job for you",
      intro: "{actor} passed this job to you.",
      button: "Open job {number}",
      outro: "",
    },
  },
  waiting: {
    label: "Waiting on something",
    when: "To the person who reported it, when the team marks the job Waiting.",
    fills: [...JOB, "actor", "reason", "expected"],
    defaults: {
      subject: "{reason}: {title} (#{number})",
      heading: "{reason}",
      intro: "{actor} has your report in hand but is waiting on something before it can be finished. {expected}",
      button: "See the job",
      outro: "",
    },
  },
  fixed: {
    label: "It's fixed",
    when: "To the person who reported it, when the team marks the job done.",
    fills: [...JOB, "actor"],
    defaults: {
      subject: "Fixed: {title} (#{number})",
      heading: "It's fixed",
      intro: "{actor} marked your report fixed.",
      button: "See the job",
      outro: "Still not right? Open the job and add an update saying what's wrong. The maintenance team sees it.",
    },
  },
  stillBroken: {
    label: "Still broken",
    when: "Not sent today: reporters can't reopen a job.",
    fills: [...JOB, "actor"],
    defaults: {
      subject: "Still broken: {title} (#{number})",
      heading: "Reported still broken",
      intro: "{actor} says this still isn't fixed, so it's back with the team as New.",
      button: "Open job {number}",
      outro: "",
    },
  },
  summary: {
    label: "Summary",
    when: "The daily or weekly round-up, to whoever is set under Summary email.",
    fills: ["date", "count", "items"],
    defaults: {
      subject: "Fix Me, {date}: {items}",
      heading: "Fix Me, {date}",
      intro: "Here's where the property's jobs stand.",
      button: "Open Fix Me",
      outro: "",
    },
  },
};

/** The words for one email: the admin's, where they changed a part, else the default. */
export function copyFor(kind: EmailKind, overrides?: EmailCopyOverrides | null): EmailCopy {
  const d = EMAILS[kind].defaults;
  const o = overrides?.[kind] ?? {};
  const out = { ...d };
  for (const part of COPY_PARTS) {
    const v = o[part];
    if (typeof v === "string" && v.trim()) out[part] = v;
  }
  return out;
}

/**
 * Swap {fill-ins} for their values. Unknown ones stay as typed, so a typo is
 * visible in the preview rather than silently vanishing. Spaces left by an
 * empty fill-in ("Needed by" with no date) are tidied.
 */
export function fill(text: string, vars: Record<string, string | number | null | undefined>): string {
  return text
    .replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k] ?? "") : m))
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,!?])/g, "$1")
    .trim();
}

/** Fill-ins in a part that this email doesn't know: shown as a warning while editing. */
export function unknownFills(kind: EmailKind, text: string): string[] {
  const ok = new Set(EMAILS[kind].fills);
  return [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => !ok.has(k)))];
}

/** Check and tidy what the settings screen sends: known emails and parts only, within length, defaults dropped. */
export function cleanOverrides(raw: unknown): { ok: true; value: EmailCopyOverrides } | { ok: false; error: string } {
  const out: EmailCopyOverrides = {};
  if (raw == null) return { ok: true, value: out };
  if (typeof raw !== "object") return { ok: false, error: "That didn't look like email wording." };
  for (const [kind, parts] of Object.entries(raw as Record<string, unknown>)) {
    if (!(EDITABLE as readonly string[]).includes(kind) || !parts || typeof parts !== "object") continue;
    const k = kind as EmailKind;
    const kept: Partial<EmailCopy> = {};
    for (const part of COPY_PARTS) {
      const v = (parts as Record<string, unknown>)[part];
      if (typeof v !== "string") continue;
      const t = v.replace(/\r\n?/g, "\n").trim();
      if (!t || t === EMAILS[k].defaults[part]) continue;
      if (t.length > PART_MAX[part]) return { ok: false, error: `${EMAILS[k].label}: the ${PART_LABEL[part].toLowerCase()} is too long (${PART_MAX[part]} characters at most).` };
      if (part === "subject" && /\n/.test(t)) return { ok: false, error: `${EMAILS[k].label}: the subject has to be one line.` };
      kept[part] = t;
    }
    if (Object.keys(kept).length) out[k] = kept;
  }
  return { ok: true, value: out };
}
