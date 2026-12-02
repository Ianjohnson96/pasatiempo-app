// The Men's Club Shootouts (Summer and Winter): two-man member match play,
// single elimination in flights, the flight winners meeting for the title.
// Shared by server and client code — no imports.

export type Season = "summer" | "winter";

/** How a match was decided. A bye is never stored; the bracket works it out. */
export type ResultKind = "played" | "conceded" | "committee" | "forfeit";

export const RESULT_KINDS: ResultKind[] = ["played", "conceded", "committee", "forfeit"];

export const RESULT_KIND_LABEL: Record<ResultKind, string> = {
  played: "Played",
  conceded: "Conceded",
  committee: "Committee decision",
  forfeit: "Forfeit",
};

export interface RoundSpec {
  name: string;
  /** First day of the window, YYYY-MM-DD (or null when not set). */
  startsOn: string | null;
  /** Last day to complete the match, YYYY-MM-DD. */
  endsOn: string | null;
}

export interface Shootout {
  id: string;
  slug: string;
  name: string;
  season: Season;
  /** "2026–27" */
  seasonLabel: string;
  /** One line under the title, e.g. "Two-Man Net Best-Ball Match Play". */
  format: string;
  flightNames: string[];
  /** Places in each flight's draw: 4, 8, 16 or 32. Fewer teams leave byes. */
  flightSize: number;
  rounds: RoundSpec[];
  /** Plain text: blank line between paragraphs, "## " headings, "- " bullets. */
  rules: string;
  /** Footer note — who to contact, e.g. the Pro Shop's number. */
  contact: string;
  published: boolean;
  /** The one shown at /shootout. */
  featured: boolean;
  updatedAt: string | null;
}

export interface Player {
  first: string;
  last: string;
  /** Never sent to the public page. */
  email?: string | null;
}

export interface Team {
  id: string;
  /** 1-based flight number. */
  flight: number;
  /** Place in the flight's draw (the number printed on the bracket). */
  seed: number;
  players: [Player, Player];
}

export interface Result {
  matchKey: string;
  winnerId: string;
  kind: ResultKind;
  /** Match-play score, e.g. "3&2", "1 up", "19 holes". */
  score: string | null;
  playedOn: string | null;
  note: string | null;
  decidedAt: string | null;
}

export const SEASON_LABEL: Record<Season, string> = { summer: "Summer", winter: "Winter" };
export const FLIGHT_SIZES = [4, 8, 16, 32] as const;
export const FLIGHT_COUNTS = [1, 2, 4] as const;
