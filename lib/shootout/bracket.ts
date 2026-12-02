// The bracket, worked out from the draw and the results. Nothing about who
// plays whom is stored: the teams sit in their draw places, the shop records
// who won each match, and everything else — who advances, byes, the
// Championship, the champion — follows from those two lists. So a corrected
// result can never leave a stale name further along the bracket.
//
// Pure: no database, no dates from the clock. Tested in bracket.test.ts.
import type { Result, RoundSpec, Team } from "./types";

export type Stage = { kind: "flight"; flight: number } | { kind: "championship" };

export interface Slot {
  team: Team | null;
  /** The place is empty for good — a bye (no team drawn there, or nothing came through). */
  bye: boolean;
  /** Where the team will come from while it is unknown, e.g. "Winner of match 3". */
  from: string | null;
}

/**
 * decided — a result is recorded; ready — both teams known, to be played;
 * waiting — at least one team still to come; bye — one team walks through;
 * empty — neither side has a team.
 */
export type MatchStatus = "decided" | "ready" | "waiting" | "bye" | "empty";

export interface Match {
  key: string;
  stage: Stage;
  /** Round number across the whole event (1-based). */
  round: number;
  /** Round number inside its stage (1-based). */
  stageRound: number;
  /** Position within its round, top to bottom (0-based). */
  slot: number;
  /** Numbered through the stage the way a printed bracket is: M1, M2… */
  number: number;
  top: Slot;
  bottom: Slot;
  status: MatchStatus;
  winner: Team | null;
  loser: Team | null;
  result: Result | null;
  /** The match the winner goes on to, or null for the final. */
  next: string | null;
}

export interface FlightBracket {
  flight: number;
  name: string;
  rounds: Match[][];
  winner: Team | null;
}

export interface Bracket {
  flights: FlightBracket[];
  /** Flight winners playing for the title. Empty with a single flight. */
  championship: Match[][];
  flightRounds: number;
  totalRounds: number;
  champion: Team | null;
  byKey: Map<string, Match>;
  /** Every match in play order: round by round, flight by flight. */
  all: Match[];
  /** Stored results that no longer fit the bracket (a result upstream changed). */
  stale: string[];
}

export function log2(n: number): number {
  return Math.round(Math.log2(n));
}

/**
 * Draw places top to bottom for an n-team bracket, so the 1 and 2 can only
 * meet in the final: 1,16,8,9,4,13,5,12,2,15,7,10,3,14,6,11 for 16 — the
 * order printed on the club's bracket sheet.
 */
export function seedOrder(n: number): number[] {
  let order = [1, 2];
  while (order.length < n) {
    const size = order.length * 2;
    order = order.flatMap((s) => [s, size + 1 - s]);
  }
  return order.slice(0, n);
}

export function flightKey(flight: number, round: number, slot: number): string {
  return `f${flight}-r${round}-m${slot}`;
}

export function championshipKey(round: number, slot: number): string {
  return `c-r${round}-m${slot}`;
}

interface Options {
  flightNames: string[];
  flightSize: number;
}

export function buildBracket(teams: Team[], results: Result[], opts: Options): Bracket {
  const flightCount = opts.flightNames.length;
  const flightRounds = log2(opts.flightSize);
  const champRounds = flightCount > 1 ? log2(flightCount) : 0;
  const resultByKey = new Map(results.map((r) => [r.matchKey, r]));
  const byKey = new Map<string, Match>();
  const used = new Set<string>();

  // Decide one match from its two places.
  const settle = (m: Omit<Match, "status" | "winner" | "loser" | "result">): Match => {
    const a = m.top.team;
    const b = m.bottom.team;
    let status: MatchStatus;
    let winner: Team | null = null;
    let loser: Team | null = null;
    let result: Result | null = null;
    if (a && b) {
      const r = resultByKey.get(m.key);
      if (r && (r.winnerId === a.id || r.winnerId === b.id)) {
        status = "decided";
        result = r;
        winner = r.winnerId === a.id ? a : b;
        loser = winner === a ? b : a;
        used.add(m.key);
      } else status = "ready";
    } else if ((a && m.bottom.bye) || (b && m.top.bye)) {
      status = "bye";
      winner = a ?? b;
    } else if (m.top.bye && m.bottom.bye) status = "empty";
    else status = "waiting";
    const match: Match = { ...m, status, winner, loser, result };
    byKey.set(match.key, match);
    return match;
  };

  // A place filled by an earlier match.
  const fromMatch = (feeder: Match, label: string): Slot => {
    if (feeder.status === "empty") return { team: null, bye: true, from: null };
    return { team: feeder.winner, bye: false, from: feeder.winner ? null : label };
  };

  // Matches are numbered once across the whole event — Flight 1's first, then
  // Flight 2's, then the Championship — so "Winner of match 13" names one match.
  let number = 1;
  const flights: FlightBracket[] = opts.flightNames.map((name, fi) => {
    const flight = fi + 1;
    const bySeed = new Map(teams.filter((t) => t.flight === flight).map((t) => [t.seed, t]));
    const order = seedOrder(opts.flightSize);
    const rounds: Match[][] = [];
    for (let r = 1; r <= flightRounds; r++) {
      const count = opts.flightSize / 2 ** r;
      const round: Match[] = [];
      for (let s = 0; s < count; s++) {
        let top: Slot;
        let bottom: Slot;
        if (r === 1) {
          const seat = (seed: number): Slot => {
            const team = bySeed.get(seed) ?? null;
            return { team, bye: !team, from: null };
          };
          top = seat(order[2 * s]);
          bottom = seat(order[2 * s + 1]);
        } else {
          const prev = rounds[r - 2];
          top = fromMatch(prev[2 * s], `Winner of match ${prev[2 * s].number}`);
          bottom = fromMatch(prev[2 * s + 1], `Winner of match ${prev[2 * s + 1].number}`);
        }
        const isFinal = r === flightRounds;
        const next = isFinal
          ? champRounds > 0
            ? championshipKey(1, Math.floor(fi / 2))
            : null
          : flightKey(flight, r + 1, Math.floor(s / 2));
        round.push(
          settle({ key: flightKey(flight, r, s), stage: { kind: "flight", flight }, round: r, stageRound: r, slot: s, number: number++, top, bottom, next }),
        );
      }
      rounds.push(round);
    }
    const final = rounds[rounds.length - 1]?.[0];
    return { flight, name, rounds, winner: final?.winner ?? null };
  });

  const championship: Match[][] = [];
  for (let r = 1; r <= champRounds; r++) {
    const count = flightCount / 2 ** r;
    const round: Match[] = [];
    for (let s = 0; s < count; s++) {
      let top: Slot;
      let bottom: Slot;
      if (r === 1) {
        const side = (fi: number): Slot => {
          const f = flights[fi];
          const final = f.rounds[f.rounds.length - 1][0];
          return fromMatch(final, `${f.name} winner`);
        };
        top = side(2 * s);
        bottom = side(2 * s + 1);
      } else {
        const prev = championship[r - 2];
        top = fromMatch(prev[2 * s], `Winner of match ${prev[2 * s].number}`);
        bottom = fromMatch(prev[2 * s + 1], `Winner of match ${prev[2 * s + 1].number}`);
      }
      const next = r === champRounds ? null : championshipKey(r + 1, Math.floor(s / 2));
      round.push(
        settle({ key: championshipKey(r, s), stage: { kind: "championship" }, round: flightRounds + r, stageRound: r, slot: s, number: number++, top, bottom, next }),
      );
    }
    championship.push(round);
  }

  const champion = champRounds > 0 ? championship[champRounds - 1][0].winner : (flights[0]?.winner ?? null);

  const all: Match[] = [];
  for (let r = 1; r <= flightRounds; r++) for (const f of flights) all.push(...f.rounds[r - 1]);
  for (const round of championship) all.push(...round);

  return {
    flights,
    championship,
    flightRounds,
    totalRounds: flightRounds + champRounds,
    champion,
    byKey,
    all,
    stale: results.map((r) => r.matchKey).filter((k) => !used.has(k)),
  };
}

/** The default round names for a format: Round of 16 … Championship. */
export function defaultRoundNames(flightCount: number, flightSize: number): string[] {
  const names: string[] = [];
  const many = flightCount > 1;
  for (let left = flightSize; left >= 2; left /= 2) {
    if (left === 2) names.push(many ? "Flight Finals" : "Final");
    else if (left === 4) names.push("Semifinals");
    else if (left === 8) names.push("Quarterfinals");
    else names.push(`Round of ${left}`);
  }
  if (flightCount === 4) names.push("Championship Semifinals");
  if (many) names.push("Championship");
  return names;
}

/** Round specs for a format, keeping any dates and names already set. */
export function fitRounds(existing: RoundSpec[], flightCount: number, flightSize: number): RoundSpec[] {
  const names = defaultRoundNames(flightCount, flightSize);
  return names.map((name, i) => existing[i] ?? { name, startsOn: null, endsOn: null });
}

/** The two teams' short name for a bracket line: "Doyle / Medved". */
export function teamShort(t: Team): string {
  return t.players.map((p) => p.last || p.first).join(" / ");
}

/** "Tyler Doyle & Shawn Medved" */
export function teamLong(t: Team): string {
  return t.players.map((p) => [p.first, p.last].filter(Boolean).join(" ")).join(" & ");
}

export type RoundPhase = "before" | "open" | "between" | "after";

/**
 * Which round is on, by the calendar: the first round whose deadline has not
 * passed. "before" — the first window hasn't opened; "between" — today falls
 * in a gap between windows; "after" — every deadline has passed.
 */
export function currentRound(rounds: RoundSpec[], today: string): { index: number; phase: RoundPhase } | null {
  if (!rounds.length) return null;
  const i = rounds.findIndex((r) => !r.endsOn || r.endsOn >= today);
  if (i === -1) return { index: rounds.length - 1, phase: "after" };
  const r = rounds[i];
  if (r.startsOn && r.startsOn > today) return { index: i, phase: i === 0 ? "before" : "between" };
  return { index: i, phase: "open" };
}

export type TeamStanding =
  | { kind: "champion"; match: Match }
  | { kind: "out"; match: Match; by: Team }
  | { kind: "playing"; match: Match; against: Team }
  | { kind: "waiting"; match: Match; from: string | null }
  | { kind: "none" };

/** Where a team stands: champions, knocked out, playing next, or waiting on an opponent. */
export function standing(b: Bracket, teamId: string): TeamStanding {
  const mine = b.all.filter((m) => m.top.team?.id === teamId || m.bottom.team?.id === teamId);
  const last = mine[mine.length - 1];
  if (!last) return { kind: "none" };
  if (last.status === "decided") {
    if (last.winner?.id !== teamId) return { kind: "out", match: last, by: last.winner! };
    if (!last.next) return { kind: "champion", match: last };
  }
  if (last.status === "ready") {
    const against = last.top.team?.id === teamId ? last.bottom.team! : last.top.team!;
    return { kind: "playing", match: last, against };
  }
  // Won (or had a bye) and the next match has no opponent yet.
  const nextKey = last.status === "waiting" ? last.key : last.next;
  const next = nextKey ? b.byKey.get(nextKey) : undefined;
  if (!next) return { kind: "champion", match: last };
  const other = next.top.team?.id === teamId ? next.bottom : next.top;
  return { kind: "waiting", match: next, from: other.from };
}

export interface Progress {
  decided: number;
  /** Matches that need a result (byes and empty places don't count). */
  total: number;
}

/** How many real matches are decided, overall or in one round. */
export function progress(b: Bracket, round?: number): Progress {
  const ms = b.all.filter((m) => (round ? m.round === round : true) && m.status !== "bye" && m.status !== "empty");
  return { decided: ms.filter((m) => m.status === "decided").length, total: ms.length };
}
