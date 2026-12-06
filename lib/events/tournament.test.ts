import { describe, expect, it } from "vitest";
import {
  cleanTeam,
  coerceAnswers,
  coerceTeam,
  duplicateMessage,
  findDuplicate,
  isAnswered,
  isValidGhin,
  missingRequired,
  needsDuplicateCheck,
  normalizeGhin,
  validateTeam,
  playerLabel,
  teamSize,
  teamMakeup,
  type TeamInput,
} from "./tournament";
import type { CustomField, EventRec, Player, Registration } from "./types";

const field = (
  id: string,
  label: string,
  scope: CustomField["scope"],
  required = true,
): CustomField => ({ id, label, type: "short_text", required, options: [], scope });

const player = (role: Player["role"], over: Partial<Player> = {}): Player => ({
  role,
  name: role === "member" ? "Mia Member" : "Gus Guest",
  email: role === "member" ? "mia@x.com" : "gus@x.com",
  ghin: role === "member" ? "1111111" : "2222222",
  answers: {},
  ...over,
});

const team = (
  m: Partial<Player> = {},
  g: Partial<Player> = {},
  teamAnswers: TeamInput["teamAnswers"] = {},
): TeamInput => ({
  players: [player("member", m), player("guest", g)],
  teamAnswers,
});

const event = (customFields: CustomField[] = []) =>
  ({ customFields }) as unknown as EventRec;

const SAME = "The member and guest can't be the same person.";

describe("GHIN", () => {
  it("normalises and validates", () => {
    expect(normalizeGhin(" 123-4567 ")).toBe("1234567");
    expect(isValidGhin("12a4")).toBe(false);
    expect(isValidGhin("")).toBe(false);
    expect(isValidGhin("123 4567")).toBe(true);
  });
});

describe("isAnswered", () => {
  it("treats blanks and empty arrays as unanswered", () => {
    expect(isAnswered([])).toBe(false);
    expect(isAnswered("  ")).toBe(false);
    expect(isAnswered(undefined)).toBe(false);
    expect(isAnswered(["M"])).toBe(true);
  });
});

describe("validateTeam", () => {
  const opts = { enforceRequired: true };

  it("accepts a good team", () => {
    expect(validateTeam(event(), team(), opts)).toBeNull();
  });

  it("flags player errors with a role prefix", () => {
    expect(validateTeam(event(), team({}, { email: "" }), opts)).toBe(
      "Guest: please enter a valid email.",
    );
    expect(validateTeam(event(), team({ name: " " }), opts)).toBe(
      "Member: please enter a name.",
    );
    expect(validateTeam(event(), team({ ghin: "" }), opts)).toBe(
      "Member: please enter a GHIN number.",
    );
    expect(validateTeam(event(), team({}, { ghin: "12a" }), opts)).toBe(
      "Guest: GHIN numbers are digits only.",
    );
  });

  it("checks required player questions only when enforced", () => {
    const ev = event([field("shirt", "Shirt size", "player")]);
    const t = team({ answers: { shirt: "L" } }, { answers: { shirt: " " } });
    expect(validateTeam(ev, t, opts)).toBe("Guest: please answer Shirt size.");
    expect(validateTeam(ev, t, { enforceRequired: false })).toBeNull();
  });

  it("checks required team questions", () => {
    const ev = event([field("tn", "Team name", "team")]);
    expect(validateTeam(ev, team(), opts)).toBe("Please answer Team name.");
    expect(validateTeam(ev, team({}, {}, { tn: "Aces" }), opts)).toBeNull();
  });

  it("rejects the same person as member and guest", () => {
    expect(
      validateTeam(event(), team({ email: "A@x.com" }, { email: "a@X.com" }), opts),
    ).toBe(SAME);
    expect(
      validateTeam(event(), team({ ghin: "123-4567" }, { ghin: "1234567" }), opts),
    ).toBe(SAME);
  });
});

describe("findDuplicate", () => {
  const existing = (
    status: Registration["status"],
    players: Player[] | null,
    id = "r1",
  ) => ({ id, status, players }) as unknown as Registration;

  it("matches a guest email against any player, normalised", () => {
    const regs = [existing("confirmed", [player("member", { email: "bob@x.com", ghin: "5555" }), player("guest", { email: "q@x.com", ghin: "6666" })])];
    expect(findDuplicate(regs, team({}, { email: " Bob@X.com" }))).toBe("guest");
  });

  it("matches a member GHIN", () => {
    const regs = [existing("waitlist", [player("member", { email: "p@x.com", ghin: "7777" }), player("guest", { email: "r@x.com", ghin: "1234567" })])];
    expect(findDuplicate(regs, team({ ghin: "123-4567" }))).toBe("member");
  });

  it("returns null when there is no clash", () => {
    const regs = [existing("confirmed", [player("member", { email: "z@z.com", ghin: "9" }), player("guest", { email: "y@z.com", ghin: "8" })])];
    expect(findDuplicate(regs, team())).toBeNull();
  });

  it("ignores cancelled, excluded and non-tournament registrations", () => {
    const clash = [player("member", { email: "bob@x.com", ghin: "5555" }), player("guest", { email: "q@x.com", ghin: "6666" })];
    const t = team({}, { email: "bob@x.com" });
    expect(findDuplicate([existing("cancelled", clash)], t)).toBeNull();
    expect(findDuplicate([existing("confirmed", clash, "r1")], t, "r1")).toBeNull();
    expect(findDuplicate([existing("confirmed", null)], t)).toBeNull();
  });

  it("points a member to their existing entry and the event's contact", () => {
    const c = { name: "Sam Lee", email: "sam@club.test" };
    expect(duplicateMessage("member", c)).toBe(
      "You're already entered on another team — one entry per member. To change it, use “Manage your registration” on this page, or email Sam Lee at sam@club.test.",
    );
    expect(duplicateMessage("guest", c)).toBe(
      "Your guest is already entered on another team, and players can only be on one. If that's a mistake, email Sam Lee at sam@club.test.",
    );
  });
  it("tells staff plainly", () => {
    expect(duplicateMessage("member", null)).toBe("The member is already on another team.");
    expect(duplicateMessage("guest", null)).toBe("The guest is already on another team.");
  });
});

describe("needsDuplicateCheck", () => {
  it("is true when a cancelled team comes back to life", () => {
    expect(needsDuplicateCheck("cancelled", "confirmed")).toBe(true);
    expect(needsDuplicateCheck("cancelled", "waitlist")).toBe(true);
  });
  it("is false for every other move", () => {
    expect(needsDuplicateCheck("cancelled", "cancelled")).toBe(false);
    expect(needsDuplicateCheck("confirmed", "cancelled")).toBe(false);
    expect(needsDuplicateCheck("waitlist", "cancelled")).toBe(false);
    expect(needsDuplicateCheck("waitlist", "confirmed")).toBe(false);
    expect(needsDuplicateCheck("confirmed", "waitlist")).toBe(false);
    expect(needsDuplicateCheck("confirmed", "confirmed")).toBe(false);
  });
});

describe("coerceAnswers", () => {
  it("keeps strings and string arrays, drops anything else", () => {
    expect(
      coerceAnswers({ a: "x", b: ["y", 3, null, "z"], c: null, d: 5, e: { f: 1 } }),
    ).toEqual({ a: "x", b: ["y", "z"] });
    expect(coerceAnswers(null)).toEqual({});
    expect(coerceAnswers("nope")).toEqual({});
    expect(coerceAnswers([1, 2])).toEqual({});
  });

  it("bounds what one public sign-up can store", () => {
    const many = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`k${i}`, "x"]));
    expect(Object.keys(coerceAnswers(many))).toHaveLength(60);
    expect((coerceAnswers({ a: "y".repeat(100_000) }).a as string).length).toBe(2000);
    expect(coerceAnswers({ a: Array(1000).fill("z") }).a).toHaveLength(50);
    expect(coerceAnswers({ ["k".repeat(200)]: "x" })).toEqual({});
  });

  it("makes missingRequired safe on hostile answers", () => {
    const fields = [field("q", "Dietary needs", "team")];
    expect(missingRequired(fields, coerceAnswers({ q: 42 }), "all")?.label).toBe(
      "Dietary needs",
    );
    expect(missingRequired(fields, coerceAnswers({ q: "none" }), "all")).toBeNull();
  });
});

describe("coerceTeam", () => {
  it("turns junk into two empty players", () => {
    for (const raw of [null, undefined, 7, "x", {}, { players: "no" }]) {
      const t = coerceTeam(raw);
      expect(t.players).toHaveLength(2);
      expect(t.players.map((p) => p.role)).toEqual(["member", "guest"]);
      expect(t.players[1]).toEqual({
        role: "guest",
        name: "",
        email: "",
        ghin: "",
        answers: {},
      });
      expect(t.teamAnswers).toEqual({});
    }
  });

  it("stringifies fields, takes at most two players and survives cleanTeam", () => {
    const t = coerceTeam({
      players: [
        { name: null, email: 5, ghin: 1234567, answers: { s: 9, m: ["a", 1] } },
        null,
        { name: "Third" },
      ],
      teamAnswers: { tn: "Aces", bad: true },
    });
    expect(t.players).toHaveLength(2);
    expect(t.players[0]).toMatchObject({
      name: "",
      email: "5",
      ghin: "1234567",
      answers: { m: ["a"] },
    });
    expect(t.players[1].name).toBe("");
    expect(t.teamAnswers).toEqual({ tn: "Aces" });
    const fields = [field("s", "S", "player"), field("m", "M", "player")];
    expect(() => cleanTeam(t, fields)).not.toThrow();
  });
});

describe("cleanTeam", () => {
  it("trims, lower-cases, forces roles and drops stale or wrong-scope keys", () => {
    const fields = [field("shirt", "Shirt", "player"), field("tn", "Team", "team")];
    const out = cleanTeam(
      {
        players: [
          player("guest", {
            name: " Mia ",
            email: " MIA@x.com ",
            ghin: "1-2",
            answers: { shirt: " L ", gone: "x", tn: "wrong" },
          }),
          player("member", { answers: { shirt: ["a", " ", " b "] } }),
        ],
        teamAnswers: { tn: " Aces ", shirt: "wrong", gone: "x" },
      },
      fields,
    );
    expect(out.players.map((p) => p.role)).toEqual(["member", "guest"]);
    expect(out.players[0].name).toBe("Mia");
    expect(out.players[0].email).toBe("mia@x.com");
    expect(out.players[0].ghin).toBe("12");
    expect(out.players[0].answers).toEqual({ shirt: "L" });
    expect(out.players[1].answers).toEqual({ shirt: ["a", "b"] });
    expect(out.teamAnswers).toEqual({ tn: "Aces" });
  });
});

describe("foursomes", () => {
  const four = { customFields: [], rules: { teamFormat: "foursome" } } as unknown as EventRec;
  const p = (role: Player["role"], n: number, over: Partial<Player> = {}): Player => ({
    role,
    name: `Player ${n}`,
    email: `p${n}@x.com`,
    ghin: `${n}${n}${n}${n}${n}${n}${n}`,
    answers: {},
    ...over,
  });
  const foursome = (roles: Player["role"][], over: Partial<Player>[] = []): TeamInput => ({
    players: roles.map((r, i) => p(r, i + 1, over[i])),
    teamAnswers: {},
  });
  const opts = { enforceRequired: true };

  it("an event's team size comes from its rules", () => {
    expect(teamSize(four)).toBe(4);
    expect(teamSize({ rules: null } as unknown as EventRec)).toBe(2);
  });
  it("labels the players: the entering member, then Player 2–4", () => {
    expect([0, 1, 2, 3].map((i) => playerLabel(4, i))).toEqual(["Member", "Player 2", "Player 3", "Player 4"]);
    expect([0, 1].map((i) => playerLabel(2, i))).toEqual(["Member", "Guest"]);
  });
  it("coerces four players: the first is always a member, the rest keep their role (guest by default)", () => {
    const t = coerceTeam({ players: [{ role: "guest" }, { role: "member" }, {}, { role: "x" }, {}] }, 4);
    expect(t.players.map((x) => x.role)).toEqual(["member", "member", "guest", "guest"]);
  });
  it("cleans all four and keeps their roles", () => {
    const t = cleanTeam(foursome(["member", "member", "guest", "guest"], [{}, { email: " P2@X.com " }]), []);
    expect(t.players).toHaveLength(4);
    expect(t.players[1]).toMatchObject({ role: "member", email: "p2@x.com" });
  });
  it("two members and two guests, or one member and three guests", () => {
    expect(validateTeam(four, foursome(["member", "member", "guest", "guest"]), opts)).toBeNull();
    expect(validateTeam(four, foursome(["member", "guest", "guest", "guest"]), opts)).toBeNull();
    expect(validateTeam(four, foursome(["member", "member", "member", "guest"]), opts)).toBe(
      "A team is two members and two guests, or one member and three guests.",
    );
  });
  it("names the player with a problem", () => {
    expect(validateTeam(four, foursome(["member", "guest", "guest", "guest"], [{}, {}, { name: "" }]), opts)).toBe(
      "Player 3: please enter a name.",
    );
  });
  it("no one on the team twice", () => {
    const t = foursome(["member", "guest", "guest", "guest"], [{}, {}, {}, { ghin: "1111111" }]);
    expect(validateTeam(four, t, opts)).toBe("Player 4 is already on this team. Each player can only be entered once.");
  });
  it("needs all four players", () => {
    expect(validateTeam(four, foursome(["member", "guest"]), opts)).toBe("Player 3: please enter a name.");
  });
  it("finds a guest in any seat already on another team", () => {
    const other = {
      id: "r9",
      status: "confirmed",
      players: [p("member", 8), p("guest", 9, { email: "taken@x.com" })],
    } as unknown as Registration;
    const t = foursome(["member", "member", "guest", "guest"], [{}, {}, {}, { email: "taken@x.com" }]);
    expect(findDuplicate([other], t)).toBe("guest");
  });
});

describe("teamMakeup", () => {
  it("counts what's been checked off, and what's still open", () => {
    expect(teamMakeup(["member", null, "guest", null])).toEqual({
      members: 1,
      guests: 1,
      open: 2,
      ok: false,
      text: "1 member · 1 guest · 2 still to check off",
    });
  });
  it("two and two, or one and three, is a full team", () => {
    expect(teamMakeup(["member", "member", "guest", "guest"])).toMatchObject({ ok: true, text: "2 members · 2 guests" });
    expect(teamMakeup(["member", "guest", "guest", "guest"])).toMatchObject({ ok: true, text: "1 member · 3 guests" });
  });
  it("four guests isn't a team", () => {
    expect(teamMakeup(["guest", "guest", "guest", "guest"]).ok).toBe(false);
  });
});
