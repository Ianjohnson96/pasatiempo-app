// The Shootout's emails to the players listed on each team. Pure: builds the
// messages, sends nothing (actions.ts sends them through lib/mail.ts).
//
//   won       — to the winning team when a result is recorded: who they beat,
//               the score, and who and when they play next.
//   lost      — to the losing team: the result, and thanks for playing.
//   opponent  — to a team already through and waiting, once the result sets
//               who they play next.
//   match     — sent by hand from Shootout → Emails: every team with a match
//               to play in the current round gets its opponents and deadline.
//
// Admins change the words of each (subject, heading, opening line, button,
// closing line) with fill-ins like {opponents}; the layout stays fixed. Only
// the parts that differ from the default are stored, on shootout.shootouts.notify.
import type { Mail } from "../mail";
import { buildBracket, currentRound, standing, teamLong, teamShort, type Bracket, type Match } from "./bracket";
import { EMAIL_RE, resultText, shortDate } from "./format";
import { SEASON_LABEL, type Result, type Shootout, type Team } from "./types";

export const SHOOTOUT_EMAILS = ["won", "lost", "opponent", "match"] as const;
export type ShootoutEmailKind = (typeof SHOOTOUT_EMAILS)[number];

export const SHO_PARTS = ["subject", "heading", "intro", "button", "outro"] as const;
export type ShoPart = (typeof SHO_PARTS)[number];
export type ShoCopy = Record<ShoPart, string>;
export type ShoWords = Partial<Record<ShootoutEmailKind, Partial<ShoCopy>>>;

export const SHO_PART_LABEL: Record<ShoPart, string> = {
  subject: "Subject",
  heading: "Heading",
  intro: "Opening line",
  button: "Button",
  outro: "Closing line",
};
export const SHO_PART_MAX: Record<ShoPart, number> = { subject: 120, heading: 80, intro: 500, button: 40, outro: 400 };

export const SHO_FILLS: Record<string, string> = {
  shootout: "The Shootout's name, like “Winter Shootout 2026–27”",
  players: "The team's first names, like “Tyler and Shawn”",
  opponents: "The other team, like “Mike Doyle & Sam Medved”",
  round: "The round, like “Quarterfinals”",
  score: "How the match was won, like “3&2” or “by concession”",
  next: "Who the winners play next, as a sentence (or that they're champions)",
  deadline: "“Play it by Mon, Jan 4.”, or nothing if the round has no end date",
};

interface Info {
  label: string;
  when: string;
  fills: string[];
  defaults: ShoCopy;
}

export const SHO_EMAIL_INFO: Record<ShootoutEmailKind, Info> = {
  won: {
    label: "You won",
    when: "To both players on the winning team, when a result is recorded.",
    fills: ["shootout", "players", "opponents", "round", "score", "next"],
    defaults: {
      subject: "{shootout}: you won your {round} match",
      heading: "Well played",
      intro: "{players}, you beat {opponents} {score} in the {round}. {next}",
      button: "See the bracket",
      outro: "",
    },
  },
  lost: {
    label: "You lost",
    when: "To both players on the losing team, when a result is recorded.",
    fills: ["shootout", "players", "opponents", "round", "score"],
    defaults: {
      subject: "{shootout}: your {round} match",
      heading: "Thanks for playing",
      intro: "{opponents} won your {round} match {score}. Thanks for playing in the {shootout}, {players}.",
      button: "See the bracket",
      outro: "",
    },
  },
  opponent: {
    label: "Next match set",
    when: "To a team already through and waiting, once a result decides who they play next.",
    fills: ["shootout", "players", "opponents", "round", "deadline"],
    defaults: {
      subject: "{shootout}: your {round} opponents",
      heading: "Your next match is set",
      intro: "{players}, you'll play {opponents} in the {round}. {deadline}",
      button: "See the bracket",
      outro: "",
    },
  },
  match: {
    label: "Your match",
    when: "Sent when you press Send on this page: every team with a match to play in the current round.",
    fills: ["shootout", "players", "opponents", "round", "deadline"],
    defaults: {
      subject: "{shootout}: your {round} match",
      heading: "Your {round} match",
      intro: "{players}, you play {opponents}. {deadline}",
      button: "See the bracket",
      outro: "",
    },
  },
};

export interface ShootoutNotify {
  /** Which emails go out by themselves when a result is recorded. */
  auto: { won: boolean; lost: boolean; opponent: boolean };
  /** Put the other team's email addresses in "Next match set" and "Your match", so the teams can set a time. */
  shareContacts: boolean;
  /** The shop's addresses that get a copy of each email (one per kind per result). */
  copyTo: string[];
  words: ShoWords;
}

export const DEFAULT_NOTIFY: ShootoutNotify = { auto: { won: true, lost: true, opponent: true }, shareContacts: false, copyTo: [], words: {} };

export function shoCopyFor(kind: ShootoutEmailKind, words: ShoWords | undefined): ShoCopy {
  const d = SHO_EMAIL_INFO[kind].defaults;
  const w = words?.[kind] ?? {};
  return Object.fromEntries(SHO_PARTS.map((p) => [p, w[p]?.trim() ? w[p]!.trim() : d[p]])) as ShoCopy;
}

/** Swap {fill-ins}; unknown ones stay as typed; tidy the gaps an empty one leaves. */
export function shoFill(text: string, vals: Record<string, string>): string {
  return text
    .replace(/\{(\w+)\}/g, (m, k: string) => (k in vals ? vals[k] : m))
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .trim();
}

export function shoUnknownFills(kind: ShootoutEmailKind, text: string): string[] {
  const ok = new Set(SHO_EMAIL_INFO[kind].fills);
  return [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].filter((k) => !ok.has(k));
}

type Clean<T> = { ok: true; value: T } | { ok: false; error: string };

/** Check what an admin saved; keep only parts that differ from the defaults. */
export function cleanNotify(raw: unknown): Clean<ShootoutNotify> {
  if (raw == null) return { ok: true, value: { ...DEFAULT_NOTIFY, auto: { ...DEFAULT_NOTIFY.auto } } };
  if (typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Those email settings didn't come through. Try again." };
  const r = raw as Record<string, unknown>;
  const a = (r.auto ?? {}) as Record<string, unknown>;
  const auto = {
    won: a.won !== false,
    lost: a.lost !== false,
    opponent: a.opponent !== false,
  };
  const copyRaw = Array.isArray(r.copyTo) ? r.copyTo : typeof r.copyTo === "string" ? r.copyTo.split(/[\s,;]+/) : [];
  const copyTo = [...new Set(copyRaw.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
  const bad = copyTo.find((e) => !EMAIL_RE.test(e));
  if (bad) return { ok: false, error: `“${bad}” isn't an email address.` };
  if (copyTo.length > 5) return { ok: false, error: "Copies can go to five addresses at most." };
  const words: ShoWords = {};
  const w = (r.words ?? {}) as Record<string, unknown>;
  if (typeof w !== "object" || Array.isArray(w)) return { ok: false, error: "The email wording didn't come through. Try again." };
  for (const kind of SHOOTOUT_EMAILS) {
    const k = w[kind] as Record<string, unknown> | undefined;
    if (!k || typeof k !== "object") continue;
    const out: Partial<ShoCopy> = {};
    for (const p of SHO_PARTS) {
      const v = typeof k[p] === "string" ? (k[p] as string).replace(/\r\n?/g, "\n").trim() : "";
      if (!v || v === SHO_EMAIL_INFO[kind].defaults[p]) continue;
      if ((p === "subject" || p === "button" || p === "heading") && v.includes("\n"))
        return { ok: false, error: `${SHO_EMAIL_INFO[kind].label}: the ${SHO_PART_LABEL[p].toLowerCase()} has to be one line.` };
      if (v.length > SHO_PART_MAX[p])
        return {
          ok: false,
          error: `${SHO_EMAIL_INFO[kind].label}: the ${SHO_PART_LABEL[p].toLowerCase()} is too long (${SHO_PART_MAX[p]} characters at most).`,
        };
      out[p] = v;
    }
    if (Object.keys(out).length) words[kind] = out;
  }
  return { ok: true, value: { auto, shareContacts: r.shareContacts === true, copyTo, words } };
}

/** Stored settings, read leniently: anything that doesn't check out falls back to the defaults. */
export function notifyFrom(raw: unknown): ShootoutNotify {
  const c = cleanNotify(raw);
  return c.ok ? c.value : { ...DEFAULT_NOTIFY, auto: { ...DEFAULT_NOTIFY.auto } };
}

// ---------------------------------------------------------------------------
// Building the messages
// ---------------------------------------------------------------------------

const C = { night: "#0c1f15", gold: "#d4b177", chalk: "#f2eee2", palm: "#546434", ink: "#17201a", muted: "#626a63", line: "#e1e2da", paper: "#f6f5f0" };
const SERIF = "'Iowan Old Style',Georgia,'Times New Roman',serif";
const SANS = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function shootoutTitle(s: Pick<Shootout, "season" | "seasonLabel">): string {
  return `${SEASON_LABEL[s.season]} Shootout${s.seasonLabel ? ` ${s.seasonLabel}` : ""}`;
}

function firstNames(t: Team): string {
  const names = t.players.map((p) => p.first || p.last).filter(Boolean);
  return names.length === 2 ? `${names[0]} and ${names[1]}` : (names[0] ?? "");
}

function roundName(s: Shootout, m: Match): string {
  return s.rounds[m.round - 1]?.name || `Round ${m.round}`;
}

function deadlineText(s: Shootout, m: Match): string {
  const end = s.rounds[m.round - 1]?.endsOn;
  return end ? `Play it by ${shortDate(end)}.` : "";
}

interface Built {
  kind: ShootoutEmailKind;
  team: Team;
  vals: Record<string, string>;
  /** The other team's players, for the contact block. */
  contacts?: Team;
}

function render(s: Shootout, b: Built, notify: ShootoutNotify, url: string): Omit<Mail, "to"> {
  const w = shoCopyFor(b.kind, notify.words);
  const f = (t: string) => shoFill(t, b.vals);
  const subject = f(w.subject);
  const heading = f(w.heading);
  const intro = f(w.intro);
  const button = f(w.button) || "See the bracket";
  const outro = f(w.outro);
  const contacts =
    notify.shareContacts && b.contacts
      ? b.contacts.players.filter((p) => p.email).map((p) => ({ name: [p.first, p.last].filter(Boolean).join(" "), email: p.email! }))
      : [];
  const title = shootoutTitle(s);
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.paper}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:${C.night};border-radius:12px 12px 0 0;padding:18px 24px;font-family:${SERIF};font-size:20px;color:${C.gold}">${esc(title)}</td></tr>
<tr><td style="background:#ffffff;border:1px solid ${C.line};border-top:0;border-radius:0 0 12px 12px;padding:28px 24px 24px;font-family:${SANS};color:${C.ink}">
<h1 style="margin:0 0 12px;font-family:${SERIF};font-size:28px;line-height:32px;font-weight:700;color:${C.ink}">${esc(heading)}</h1>
<p style="margin:0;font-size:16px;line-height:24px">${esc(intro)}</p>
${
  contacts.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 0;border-top:1.5px solid ${C.night}">${contacts
        .map(
          (c) =>
            `<tr><td style="padding:10px 0;border-bottom:1px solid ${C.line};font-size:15px;line-height:21px"><b>${esc(c.name)}</b><br><a href="mailto:${esc(c.email)}" style="color:${C.palm}">${esc(c.email)}</a></td></tr>`,
        )
        .join("")}</table>`
    : ""
}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 4px"><tr><td style="background:${C.palm};border-radius:999px"><a href="${esc(url)}" style="display:inline-block;padding:13px 26px;font-family:${SANS};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none">${esc(button)}</a></td></tr></table>
${outro ? `<p style="margin:18px 0 0;font-size:15px;line-height:22px">${esc(outro).replace(/\n/g, "<br>")}</p>` : ""}
${s.contact ? `<p style="margin:22px 0 0;padding-top:14px;border-top:1px solid ${C.line};font-size:13px;line-height:19px;color:${C.muted}">${esc(s.contact)}</p>` : ""}
</td></tr></table>
<p style="margin:14px 0 0;font-family:${SANS};font-size:12px;line-height:18px;color:${C.muted}">You're getting this because you're playing in the ${esc(title)} at Pasatiempo.</p>
</td></tr></table></body></html>`;
  const text = [
    heading,
    "",
    intro,
    ...(contacts.length ? ["", ...contacts.map((c) => `${c.name}: ${c.email}`)] : []),
    "",
    `${button}: ${url}`,
    ...(outro ? ["", outro] : []),
    ...(s.contact ? ["", s.contact] : []),
  ].join("\n");
  return { subject, html, text };
}

/** One message per player with an email address. */
function toPlayers(team: Team, msg: Omit<Mail, "to">): Mail[] {
  const seen = new Set<string>();
  return team.players
    .map((p) => p.email?.trim().toLowerCase())
    .filter((e): e is string => !!e && EMAIL_RE.test(e) && !seen.has(e) && !!seen.add(e))
    .map((to) => ({ to, ...msg }));
}

function copies(notify: ShootoutNotify, msg: Omit<Mail, "to">, about: string): Mail[] {
  return notify.copyTo.map((to) => ({ to, ...msg, subject: `Copy: ${msg.subject}`, text: `(${about})\n\n${msg.text}` }));
}

function nextSentence(s: Shootout, b: Bracket, winner: Team): string {
  const st = standing(b, winner.id);
  if (st.kind === "champion") return `That makes you the champions of the ${shootoutTitle(s)}. Congratulations!`;
  if (st.kind === "playing") {
    const d = deadlineText(s, st.match);
    return `Next you play ${teamLong(st.against)} in the ${roundName(s, st.match)}.${d ? ` ${d}` : ""}`;
  }
  if (st.kind === "waiting")
    return `In the ${roundName(s, st.match)} you'll play the ${st.from ? st.from.charAt(0).toLowerCase() + st.from.slice(1) : "team that comes through"}.`;
  return "";
}

export interface ResultMails {
  mails: Mail[];
  /** Which emails went into the list, for the activity log. */
  kinds: ShootoutEmailKind[];
}

/**
 * The emails a newly recorded result sends: "You won" and "You lost" to the
 * two teams, and "Next match set" to the team already waiting in the winner's
 * next match. Built from the bracket after the result is saved.
 */
export function resultMails(s: Shootout, teams: Team[], results: Result[], matchKey: string, url: string, notify: ShootoutNotify): ResultMails {
  const b = buildBracket(teams, results, s);
  const m = b.byKey.get(matchKey);
  if (!m || m.status !== "decided" || !m.winner || !m.loser || !m.result) return { mails: [], kinds: [] };
  const score = resultText(m.result);
  const round = roundName(s, m);
  const built: Built[] = [];
  const st = standing(b, m.winner.id);
  if (notify.auto.won)
    built.push({
      kind: "won",
      team: m.winner,
      contacts: st.kind === "playing" ? st.against : undefined,
      vals: { shootout: shootoutTitle(s), players: firstNames(m.winner), opponents: teamLong(m.loser), round, score, next: nextSentence(s, b, m.winner) },
    });
  if (notify.auto.lost)
    built.push({
      kind: "lost",
      team: m.loser,
      vals: { shootout: shootoutTitle(s), players: firstNames(m.loser), opponents: teamLong(m.winner), round, score },
    });
  if (notify.auto.opponent && st.kind === "playing") {
    const waiting = st.against;
    built.push({
      kind: "opponent",
      team: waiting,
      contacts: m.winner,
      vals: {
        shootout: shootoutTitle(s),
        players: firstNames(waiting),
        opponents: teamLong(m.winner),
        round: roundName(s, st.match),
        deadline: deadlineText(s, st.match),
      },
    });
  }
  const mails: Mail[] = [];
  for (const x of built) {
    const msg = render(s, x, notify, url);
    mails.push(...toPlayers(x.team, msg), ...copies(notify, msg, `sent to ${teamShort(x.team)}`));
  }
  return { mails, kinds: built.map((x) => x.kind) };
}

/** The matches "Your match" goes to: both teams known, no result yet, in the round that's on. */
export function matchesToPlay(s: Shootout, b: Bracket, today: string): Match[] {
  const cur = currentRound(s.rounds, today);
  const ready = b.all.filter((m) => m.status === "ready");
  if (!cur) return ready;
  const inRound = ready.filter((m) => m.round === cur.index + 1);
  return inRound.length ? inRound : ready;
}

/** "Your match" to both teams of each match still to play. The shop gets one copy in all. */
export function matchMails(
  s: Shootout,
  teams: Team[],
  results: Result[],
  url: string,
  notify: ShootoutNotify,
  today: string,
): { mails: Mail[]; matches: number } {
  const b = buildBracket(teams, results, s);
  const ms = matchesToPlay(s, b, today);
  const mails: Mail[] = [];
  let sample: Omit<Mail, "to"> | null = null;
  for (const m of ms) {
    for (const [team, other] of [
      [m.top.team!, m.bottom.team!],
      [m.bottom.team!, m.top.team!],
    ] as const) {
      const msg = render(
        s,
        {
          kind: "match",
          team,
          contacts: other,
          vals: { shootout: shootoutTitle(s), players: firstNames(team), opponents: teamLong(other), round: roundName(s, m), deadline: deadlineText(s, m) },
        },
        notify,
        url,
      );
      sample ??= msg;
      mails.push(...toPlayers(team, msg));
    }
  }
  if (sample) mails.push(...copies(notify, sample, `one of ${ms.length * 2} sent, one per team`));
  return { mails, matches: ms.length };
}

/** A made-up match for the editor's preview and "Send me a test". */
export function sampleShootoutEmail(kind: ShootoutEmailKind, notify: ShootoutNotify, url: string): Omit<Mail, "to"> {
  const s: Shootout = {
    id: "sample",
    slug: "winter-2026-27",
    name: "Winter Shootout",
    season: "winter",
    seasonLabel: "2026–27",
    format: "Two-Man Net Best-Ball Match Play",
    flightNames: ["Flight 1"],
    flightSize: 8,
    rounds: [
      { name: "Quarterfinals", startsOn: "2026-12-01", endsOn: "2026-12-21" },
      { name: "Semifinals", startsOn: "2026-12-22", endsOn: "2027-01-11" },
    ],
    rules: "",
    contact: "Questions? Call the Golf Shop at (831) 459-9155.",
    published: true,
    featured: true,
    updatedAt: null,
  };
  const us: Team = {
    id: "a",
    flight: 1,
    seed: 1,
    players: [
      { first: "Tyler", last: "Doyle" },
      { first: "Shawn", last: "Medved" },
    ],
  };
  const them: Team = {
    id: "b",
    flight: 1,
    seed: 8,
    players: [
      { first: "Mike", last: "Reyes", email: "mike@example.com" },
      { first: "Sam", last: "Okafor", email: "sam@example.com" },
    ],
  };
  const m = { round: 1 } as Match;
  const base = { shootout: shootoutTitle(s), players: firstNames(us), opponents: teamLong(them), round: roundName(s, m) };
  const vals: Record<ShootoutEmailKind, Record<string, string>> = {
    won: { ...base, score: "3&2", next: "Next you play Chris Lane & Ben Ito in the Semifinals. Play it by Mon, Jan 11." },
    lost: { ...base, score: "3&2" },
    opponent: { ...base, round: "Semifinals", deadline: "Play it by Mon, Jan 11." },
    match: { ...base, deadline: deadlineText(s, m) },
  };
  return render(s, { kind, team: us, contacts: kind === "opponent" || kind === "match" ? them : undefined, vals: vals[kind] }, notify, url);
}
