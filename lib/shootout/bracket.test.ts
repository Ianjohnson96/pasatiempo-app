import { describe, expect, it } from "vitest";
import { buildBracket, currentRound, defaultRoundNames, fitRounds, progress, seedOrder, standing, teamShort } from "./bracket";
import { normalizeScore, parseRules, parseTeamList, resultBadge } from "./format";
import type { Result, Team } from "./types";

// Two flights of 16, like the 2026–27 Winter Shootout.
function field(perFlight = 16, flights = 2): Team[] {
  const teams: Team[] = [];
  for (let f = 1; f <= flights; f++)
    for (let s = 1; s <= perFlight; s++)
      teams.push({ id: `t${f}-${s}`, flight: f, seed: s, players: [{ first: "A", last: `F${f}S${s}a` }, { first: "B", last: `F${f}S${s}b` }] });
  return teams;
}

const win = (matchKey: string, winnerId: string): Result => ({ matchKey, winnerId, kind: "played", score: "2&1", playedOn: null, note: null, decidedAt: null });
const opts = { flightNames: ["Flight 1", "Flight 2"], flightSize: 16 };

describe("seedOrder", () => {
  it("matches the club's printed bracket", () => {
    expect(seedOrder(16)).toEqual([1, 16, 8, 9, 4, 13, 5, 12, 2, 15, 7, 10, 3, 14, 6, 11]);
    expect(seedOrder(4)).toEqual([1, 4, 2, 3]);
  });
});

describe("buildBracket", () => {
  it("lays out two flights and a championship", () => {
    const b = buildBracket(field(), [], opts);
    expect(b.flights).toHaveLength(2);
    expect(b.flights[0].rounds.map((r) => r.length)).toEqual([8, 4, 2, 1]);
    expect(b.championship.map((r) => r.length)).toEqual([1]);
    expect(b.totalRounds).toBe(5);
    const first = b.flights[0].rounds[0][0];
    expect([first.top.team?.seed, first.bottom.team?.seed]).toEqual([1, 16]);
    expect(first.status).toBe("ready");
    expect(b.flights[0].rounds[1][0].status).toBe("waiting");
    expect(b.flights[0].rounds[1][0].top.from).toBe("Winner of match 1");
    expect(b.championship[0][0].top.from).toBe("Flight 1 winner");
    expect(progress(b)).toEqual({ decided: 0, total: 31 });
  });

  it("advances winners and crowns a champion", () => {
    const teams = field(4, 2);
    const o = { flightNames: ["A", "B"], flightSize: 4 };
    const results = [
      win("f1-r1-m0", "t1-1"),
      win("f1-r1-m1", "t1-3"),
      win("f1-r2-m0", "t1-3"),
      win("f2-r1-m0", "t2-4"),
      win("f2-r1-m1", "t2-2"),
      win("f2-r2-m0", "t2-4"),
    ];
    let b = buildBracket(teams, results, o);
    expect(b.flights[0].winner?.id).toBe("t1-3");
    expect(b.championship[0][0].status).toBe("ready");
    expect(standing(b, "t1-3")).toMatchObject({ kind: "playing" });
    expect(standing(b, "t1-1")).toMatchObject({ kind: "out" });
    b = buildBracket(teams, [...results, win("c-r1-m0", "t2-4")], o);
    expect(b.champion?.id).toBe("t2-4");
    expect(standing(b, "t2-4").kind).toBe("champion");
    expect(b.stale).toEqual([]);
  });

  it("gives byes for empty places and carries the team through", () => {
    const teams = field(16, 1).filter((t) => t.seed <= 14); // 15 and 16 empty
    const b = buildBracket(teams, [], { flightNames: ["Only"], flightSize: 16 });
    const m1 = b.flights[0].rounds[0][0]; // 1 v 16
    expect(m1.status).toBe("bye");
    expect(m1.winner?.seed).toBe(1);
    expect(b.flights[0].rounds[1][0].top.team?.seed).toBe(1);
    expect(b.championship).toEqual([]);
    expect(standing(b, "t1-1")).toMatchObject({ kind: "waiting", from: "Winner of match 2" });
  });

  it("marks results stale when an earlier result changes", () => {
    const results = [win("f1-r1-m0", "t1-1"), win("f1-r1-m1", "t1-8"), win("f1-r2-m0", "t1-1")];
    expect(buildBracket(field(), results, opts).stale).toEqual([]);
    results[0] = win("f1-r1-m0", "t1-16");
    const b = buildBracket(field(), results, opts);
    expect(b.stale).toEqual(["f1-r2-m0"]);
    expect(b.flights[0].rounds[1][0].status).toBe("ready");
  });

  it("ignores a result naming a team not in the match", () => {
    const b = buildBracket(field(), [win("f1-r1-m0", "t1-5")], opts);
    expect(b.flights[0].rounds[0][0].status).toBe("ready");
    expect(b.stale).toEqual(["f1-r1-m0"]);
  });

  it("supports four flights", () => {
    const b = buildBracket(field(8, 4), [], { flightNames: ["1", "2", "3", "4"], flightSize: 8 });
    expect(b.championship.map((r) => r.length)).toEqual([2, 1]);
    expect(b.totalRounds).toBe(5);
  });
});

describe("rounds", () => {
  it("names rounds for the format", () => {
    expect(defaultRoundNames(2, 16)).toEqual(["Round of 16", "Quarterfinals", "Semifinals", "Flight Finals", "Championship"]);
    expect(defaultRoundNames(1, 8)).toEqual(["Quarterfinals", "Semifinals", "Final"]);
  });

  it("keeps dates when the format changes", () => {
    const r = fitRounds([{ name: "R1", startsOn: "2026-11-24", endsOn: "2026-12-14" }], 2, 16);
    expect(r).toHaveLength(5);
    expect(r[0].name).toBe("R1");
  });

  it("finds the round in play", () => {
    const rounds = [
      { name: "1", startsOn: "2026-11-24", endsOn: "2026-12-14" },
      { name: "2", startsOn: "2026-12-15", endsOn: "2027-01-04" },
    ];
    expect(currentRound(rounds, "2026-11-01")).toEqual({ index: 0, phase: "before" });
    expect(currentRound(rounds, "2026-12-14")).toEqual({ index: 0, phase: "open" });
    expect(currentRound(rounds, "2026-12-20")).toEqual({ index: 1, phase: "open" });
    expect(currentRound(rounds, "2027-02-01")).toEqual({ index: 1, phase: "after" });
  });
});

describe("format", () => {
  it("tidies scores", () => {
    expect(normalizeScore("3 & 2")).toBe("3&2");
    expect(normalizeScore("1UP")).toBe("1 up");
    expect(normalizeScore("19")).toBe("19 holes");
    expect(normalizeScore("20th")).toBe("20 holes");
  });

  it("reads the bracket sheet's team lines", () => {
    const { teams, errors } = parseTeamList(
      "Doyle, Tyler + Medved, Shawn 1\n16 Born, Rob + Smith, Scott <rob@example.com>\nPereyra, Dan & Sasseen, David",
    );
    expect(errors).toEqual([]);
    expect(teams.map((t) => t.seed)).toEqual([1, 2, 16]);
    expect(teams[0].players[1]).toEqual({ first: "Shawn", last: "Medved" });
    expect(teams[2].players[1].email).toBe("rob@example.com");
    expect(teamShort({ id: "x", flight: 1, seed: 1, players: teams[0].players })).toBe("Doyle / Medved");
  });

  it("reports lines it can't read", () => {
    const { errors } = parseTeamList("Just One Name\n1 A + B\n1 C + D");
    expect(errors).toHaveLength(2);
  });

  it("parses rules text", () => {
    expect(parseRules("## Format\nNet best ball.\nMatch play.\n\n- One\n- Two")).toEqual([
      { kind: "h", text: "Format" },
      { kind: "p", text: "Net best ball. Match play." },
      { kind: "ul", items: ["One", "Two"] },
    ]);
  });
});

describe("resultBadge", () => {
  it("shortens extra holes to an ordinal", () => {
    expect(resultBadge({ kind: "played", score: "19 holes" })).toBe("19th");
    expect(resultBadge({ kind: "played", score: "21 holes" })).toBe("21st");
    expect(resultBadge({ kind: "played", score: "22 holes" })).toBe("22nd");
    expect(resultBadge({ kind: "played", score: "3&2" })).toBe("3&2");
    expect(resultBadge({ kind: "committee", score: "" })).toBe("Cmte");
  });
});

describe("match numbers", () => {
  it("run once across both flights and the Championship", () => {
    const teams = [1, 2].flatMap((flight) =>
      Array.from({ length: 4 }, (_, i) => ({ id: `t${flight}-${i + 1}`, flight, seed: i + 1, players: [{ first: "A", last: `P${flight}${i}` }] })),
    );
    const b = buildBracket(teams as never, [], { flightNames: ["Flight 1", "Flight 2"], flightSize: 4 });
    expect(b.flights[0].rounds.flat().map((m) => m.number)).toEqual([1, 2, 3]);
    expect(b.flights[1].rounds.flat().map((m) => m.number)).toEqual([4, 5, 6]);
    expect(b.championship[0][0].number).toBe(7);
    expect(b.flights[1].rounds[1][0].top.from).toBe("Winner of match 4");
  });
});
