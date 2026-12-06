// Pure rules for tournament teams: GHIN handling, answer checks, team
// validation and duplicate detection. No database access.
//
// A team is a pair (Member + Guest) or, when the event says so
// (rules.teamFormat "foursome"), four players: the member entering the team
// plus three more, each a member or a guest — two members and two guests, or
// one member and three guests.
import type {
  Answer,
  Answers,
  CustomField,
  EventRec,
  FieldScope,
  Player,
  PlayerRole,
  RegStatus,
  Registration,
} from "./types";

export interface TeamInput {
  players: Player[];
  teamAnswers: Answers;
}

const ROLES: PlayerRole[] = ["member", "guest"];
const ROLE_LABEL: Record<PlayerRole, string> = {
  member: "Member",
  guest: "Guest",
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type TeamSize = 2 | 4;

/** How many players a team has on this event. */
export function teamSize(event: Pick<EventRec, "rules">): TeamSize {
  return event.rules?.teamFormat === "foursome" ? 4 : 2;
}

/** What a player's seat is called: Member / Guest, or Member then Player 2–4. */
export function playerLabel(size: TeamSize, i: number): string {
  if (size === 2) return ROLE_LABEL[ROLES[i]];
  return i === 0 ? "Member" : `Player ${i + 1}`;
}

/** The role each seat starts with on a new team. */
export function startRoles(size: TeamSize): PlayerRole[] {
  return size === 2 ? [...ROLES] : ["member", "guest", "guest", "guest"];
}

// A pair's roles follow position; in a foursome the first seat is always the
// entering member and the others say which they are.
function seatRole(size: TeamSize, i: number, raw: unknown): PlayerRole {
  if (size === 2 || i === 0) return startRoles(size)[i];
  return raw === "member" ? "member" : "guest";
}

export function normalizeGhin(s: string): string {
  return s.replace(/[\s-]/g, "").trim();
}

export function isValidGhin(s: string): boolean {
  const g = normalizeGhin(s);
  return g !== "" && /^\d+$/.test(g);
}

export function isAnswered(a: Answer | undefined): boolean {
  if (a === undefined) return false;
  if (Array.isArray(a)) return a.some((x) => x.trim() !== "");
  return a.trim() !== "";
}

// First required field in scope that has no answer, or null.
export function missingRequired(
  fields: CustomField[],
  answers: Answers,
  scope: FieldScope | "all",
): CustomField | null {
  for (const f of fields) {
    if (!f.required) continue;
    if (scope !== "all" && f.scope !== scope) continue;
    if (!isAnswered(answers[f.id])) return f;
  }
  return null;
}

function cleanAnswers(
  answers: Answers,
  fields: CustomField[],
  scope: FieldScope,
): Answers {
  const out: Answers = {};
  for (const f of fields) {
    if (f.scope !== scope) continue;
    const a = answers?.[f.id];
    if (a === undefined) continue;
    out[f.id] = Array.isArray(a)
      ? a.map((x) => x.trim()).filter((x) => x !== "")
      : a.trim();
  }
  return out;
}

// Server actions receive client data. Keep only string or string[] answers so
// the trim-based checks below can't throw on null, numbers or objects.
// Answers come from the public form: bounded so one sign-up can't store
// megabytes or thousands of keys.
const ANSWER_KEYS_MAX = 60;
const ANSWER_KEY_LEN = 100;
const ANSWER_TEXT_MAX = 2000;
const ANSWER_CHOICES_MAX = 50;
const ANSWER_CHOICE_LEN = 300;

export function coerceAnswers(raw: unknown): Answers {
  const out: Answers = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, ANSWER_KEYS_MAX)) {
    if (k.length > ANSWER_KEY_LEN) continue;
    if (typeof v === "string") out[k] = v.slice(0, ANSWER_TEXT_MAX);
    else if (Array.isArray(v))
      out[k] = v
        .filter((x): x is string => typeof x === "string")
        .slice(0, ANSWER_CHOICES_MAX)
        .map((x) => x.slice(0, ANSWER_CHOICE_LEN));
  }
  return out;
}

// Shape untrusted input into a TeamInput: exactly `size` players (missing
// ones empty), string fields, string/string[] answers.
export function coerceTeam(raw: unknown, size: TeamSize = 2): TeamInput {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = Array.isArray(r.players) ? r.players.slice(0, size) : [];
  const players = startRoles(size).map((_, i) => {
    const p = (list[i] && typeof list[i] === "object" ? list[i] : {}) as Record<
      string,
      unknown
    >;
    return {
      role: seatRole(size, i, p.role),
      name: String(p.name ?? ""),
      email: String(p.email ?? ""),
      ghin: String(p.ghin ?? ""),
      answers: coerceAnswers(p.answers),
    };
  });
  return { players, teamAnswers: coerceAnswers(r.teamAnswers) };
}

export function cleanTeam(input: TeamInput, fields: CustomField[]): TeamInput {
  const size: TeamSize = input.players.length > 2 ? 4 : 2;
  const players = startRoles(size).map((_, i) => {
    const p = input.players[i];
    return {
      role: seatRole(size, i, p?.role),
      name: (p?.name ?? "").trim(),
      email: (p?.email ?? "").trim().toLowerCase(),
      ghin: normalizeGhin(p?.ghin ?? ""),
      answers: cleanAnswers(p?.answers ?? {}, fields, "player"),
    };
  });
  return {
    players,
    teamAnswers: cleanAnswers(input.teamAnswers ?? {}, fields, "team"),
  };
}

function playerError(p: Player): string | null {
  if (!p.name.trim()) return "please enter a name.";
  if (!EMAIL_RE.test(p.email.trim())) return "please enter a valid email.";
  if (!normalizeGhin(p.ghin)) return "please enter a GHIN number.";
  if (!isValidGhin(p.ghin)) return "GHIN numbers are digits only.";
  return null;
}

export function validateTeam(
  event: EventRec,
  team: TeamInput,
  opts: { enforceRequired: boolean },
): string | null {
  const size = teamSize(event);
  const seats = startRoles(size).map((_, i) => ({ label: playerLabel(size, i), p: team.players[i] }));
  for (const { label, p } of seats) {
    const err = p ? playerError(p) : "please enter a name.";
    if (err) return `${label}: ${err}`;
  }
  const players = seats.map((x) => x.p);
  const same = (a: Player, b: Player) =>
    a.email.trim().toLowerCase() === b.email.trim().toLowerCase() ||
    normalizeGhin(a.ghin) === normalizeGhin(b.ghin);
  if (size === 2) {
    if (same(players[0], players[1])) return "The member and guest can't be the same person.";
  } else {
    for (let i = 1; i < players.length; i++)
      if (players.slice(0, i).some((q) => same(q, players[i])))
        return `${seats[i].label} is already on this team. Each player can only be entered once.`;
    const members = players.filter((x) => x.role === "member").length;
    if (members < 1 || members > 2)
      return "A team is two members and two guests, or one member and three guests.";
  }
  if (opts.enforceRequired) {
    for (const { label, p } of seats) {
      const f = missingRequired(event.customFields, p.answers, "player");
      if (f) return `${label}: please answer ${f.label}.`;
    }
    const f = missingRequired(event.customFields, team.teamAnswers, "team");
    if (f) return `Please answer ${f.label}.`;
  }
  return null;
}

// The first incoming player (member first) already on another live team.
export function findDuplicate(
  regs: Registration[],
  team: TeamInput,
  excludeRegId?: string,
): PlayerRole | null {
  const others = regs.filter(
    (r) =>
      r.players != null &&
      r.id !== excludeRegId &&
      (r.status === "confirmed" || r.status === "waitlist"),
  );
  const emails = new Set<string>();
  const ghins = new Set<string>();
  for (const r of others) {
    for (const p of r.players ?? []) {
      const e = p.email.trim().toLowerCase();
      const g = normalizeGhin(p.ghin);
      if (e) emails.add(e);
      if (g) ghins.add(g);
    }
  }
  // the entering member first, then the rest in seat order
  for (const p of team.players) {
    const e = p.email.trim().toLowerCase();
    const g = normalizeGhin(p.ghin);
    if ((e && emails.has(e)) || (g && ghins.has(g))) return p.role;
  }
  return null;
}

// A status change that brings a cancelled team back onto the live list
// (confirmed or waitlist) must be checked for duplicates first: its players
// may have entered another team while it was cancelled.
export function needsDuplicateCheck(from: RegStatus, to: RegStatus): boolean {
  return from === "cancelled" && (to === "confirmed" || to === "waitlist");
}

/**
 * Why a team can't be entered: one of its players is already on another team.
 * Members are pointed to their own entry and the event's contact; staff
 * (contact null) get it plainly.
 */
export function duplicateMessage(
  role: PlayerRole,
  contact: { name: string; email: string } | null,
): string {
  if (!contact) return `The ${role} is already on another team.`;
  const who = `${contact.name} at ${contact.email}`;
  return role === "guest"
    ? `Your guest is already entered on another team, and players can only be on one. If that's a mistake, email ${who}.`
    : `You're already entered on another team — one entry per member. To change it, use “Manage your registration” on this page, or email ${who}.`;
}

export interface TeamMakeup {
  members: number;
  guests: number;
  open: number; // players not yet checked off as member or guest
  ok: boolean; // a full foursome: 2 + 2 or 1 + 3
  text: string; // "1 member · 3 guests"
}

/** Where a foursome stands as players are checked off (null = not chosen yet). */
export function teamMakeup(roles: (PlayerRole | null)[]): TeamMakeup {
  const members = roles.filter((r) => r === "member").length;
  const guests = roles.filter((r) => r === "guest").length;
  const open = roles.length - members - guests;
  const n = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;
  const parts = [n(members, "member"), n(guests, "guest")];
  if (open) parts.push(`${open} still to check off`);
  return {
    members,
    guests,
    open,
    ok: open === 0 && roles.length === 4 && (members === 1 || members === 2),
    text: parts.join(" · "),
  };
}
