// Small pure helpers for the Shootouts: dates, scores, names, the pasted team
// list and the rules text. Shared by server and client code.
import type { Player, Result, ResultKind } from "./types";

const TZ = "America/Los_Angeles";

/** Today at the club, YYYY-MM-DD. */
export function clubToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function asDate(d: string): Date {
  return new Date(`${d}T12:00:00Z`);
}

/** "Mon, Dec 14" */
export function shortDate(d: string | null | undefined): string {
  if (!d) return "";
  return asDate(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** "Monday, January 4" */
export function longDate(d: string | null | undefined): string {
  if (!d) return "";
  return asDate(d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
}

/** "Dec 14" */
export function monthDay(d: string | null | undefined): string {
  if (!d) return "";
  return asDate(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** "Nov 24 – Dec 14" */
export function windowLabel(start: string | null, end: string | null): string {
  if (start && end) return `${monthDay(start)} – ${monthDay(end)}`;
  if (end) return `By ${monthDay(end)}`;
  if (start) return `From ${monthDay(start)}`;
  return "Dates to come";
}

/** Whole days from a to b (both YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  return Math.round((asDate(b).getTime() - asDate(a).getTime()) / 86_400_000);
}

/** The match-play scores offered as one-tap choices. */
export const SCORE_CHOICES = ["1 up", "2 up", "2&1", "3&2", "4&3", "5&4", "6&5", "7&6", "8&7", "19 holes", "20 holes", "21 holes"];

/** Tidy a typed score: "3 & 2" → "3&2", "1UP" → "1 up", "19" → "19 holes". */
export function normalizeScore(s: string): string {
  const t = s.trim().replace(/\s+/g, " ");
  if (!t) return "";
  let m = t.match(/^(\d{1,2})\s*(?:&|and)\s*(\d{1,2})$/i);
  if (m) return `${m[1]}&${m[2]}`;
  m = t.match(/^(\d)\s*up$/i);
  if (m) return `${m[1]} up`;
  m = t.match(/^(19|2\d)(?:\s*(?:holes?|th))?$/i);
  if (m) return `${m[1]} holes`;
  return t;
}

/** How the result reads after the winner: "3&2", "by concession", "by committee decision". */
export function resultText(r: Pick<Result, "kind" | "score">): string {
  const k: Record<ResultKind, string> = {
    played: r.score ? r.score : "",
    conceded: "by concession",
    committee: "by committee decision",
    forfeit: "by forfeit",
  };
  return k[r.kind];
}

/** The short badge on a bracket line: "3&2", "CON", "CMTE", "FFT". */
function ordinal(n: number): string {
  const t = n % 100;
  const suffix = t >= 11 && t <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${suffix}`;
}

export function resultBadge(r: Pick<Result, "kind" | "score">): string {
  // Extra holes read "19th" on the bracket, where room is tight.
  if (r.kind === "played") return (r.score ?? "").replace(/^(\d+) holes?$/i, (_, n: string) => ordinal(Number(n))) || "W";
  return { conceded: "Conc.", committee: "Cmte", forfeit: "Fft" }[r.kind];
}

/** "Doyle, Tyler" or "Tyler Doyle" → { first, last }. */
export function parsePlayer(s: string): Player {
  const t = s.trim().replace(/\s+/g, " ");
  if (t.includes(",")) {
    const [last, ...rest] = t.split(",");
    return { last: last.trim(), first: rest.join(",").trim() };
  }
  const parts = t.split(" ");
  if (parts.length === 1) return { first: "", last: parts[0] };
  return { first: parts.slice(0, -1).join(" "), last: parts[parts.length - 1] };
}

export interface ParsedTeam {
  seed: number;
  players: [Player, Player];
}

/**
 * A pasted team list, one team per line, in the bracket sheet's own form:
 *   "Doyle, Tyler + Medved, Shawn  1"   or   "1  Doyle, Tyler + Medved, Shawn"
 * Partners are split on +, & or /. An email in <angle brackets> or after a
 * name is picked up for that player. A line without a number takes the next
 * free place in the draw.
 */
export function parseTeamList(text: string): { teams: ParsedTeam[]; errors: string[] } {
  const teams: ParsedTeam[] = [];
  const errors: string[] = [];
  const taken = new Set<number>();
  const pending: { line: number; players: [Player, Player] }[] = [];
  const EMAIL = /<?([^\s<>@,]+@[^\s<>@,]+\.[^\s<>@,]+)>?/;
  text.split(/\r?\n/).forEach((raw, i) => {
    let line = raw.replace(/\t/g, " ").trim();
    if (!line) return;
    let seed: number | null = null;
    const lead = line.match(/^(\d{1,2})[.)]?\s+(.*)$/);
    const tail = line.match(/^(.*?)\s+(\d{1,2})$/);
    if (lead) {
      seed = Number(lead[1]);
      line = lead[2];
    } else if (tail) {
      seed = Number(tail[2]);
      line = tail[1];
    }
    const halves = line.split(/\s*(?:\+|&|\/)\s*/).filter(Boolean);
    if (halves.length !== 2) {
      errors.push(`Line ${i + 1}: expected two players joined by "+" — "${raw.trim()}"`);
      return;
    }
    const players = halves.map((h) => {
      const em = h.match(EMAIL);
      const p = parsePlayer(em ? h.replace(em[0], "") : h);
      return em ? { ...p, email: em[1].toLowerCase() } : p;
    }) as [Player, Player];
    if (seed !== null) {
      if (taken.has(seed)) {
        errors.push(`Line ${i + 1}: place ${seed} is used twice`);
        return;
      }
      taken.add(seed);
      teams.push({ seed, players });
    } else pending.push({ line: i + 1, players });
  });
  let next = 1;
  for (const p of pending) {
    while (taken.has(next)) next++;
    taken.add(next);
    teams.push({ seed: next, players: p.players });
  }
  teams.sort((a, b) => a.seed - b.seed);
  return { teams, errors };
}

export type RulesBlock = { kind: "h"; text: string } | { kind: "p"; text: string } | { kind: "ul"; items: string[] };

/** The rules text as blocks: "## " headings, "- " bullets, blank lines between paragraphs. */
export function parseRules(text: string): RulesBlock[] {
  const blocks: RulesBlock[] = [];
  let para: string[] = [];
  let list: string[] | null = null;
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", text: para.join(" ") });
    para = [];
    if (list) blocks.push({ kind: "ul", items: list });
    list = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) flush();
    else if (line.startsWith("## ")) {
      flush();
      blocks.push({ kind: "h", text: line.slice(3).trim() });
    } else if (/^[-•*]\s+/.test(line)) {
      if (para.length) {
        blocks.push({ kind: "p", text: para.join(" ") });
        para = [];
      }
      (list ??= []).push(line.replace(/^[-•*]\s+/, ""));
    } else {
      if (list) {
        blocks.push({ kind: "ul", items: list });
        list = null;
      }
      para.push(line);
    }
  }
  flush();
  return blocks;
}

/** "Winter Shootout 2026–27" → "winter-shootout-2026-27" */
export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
