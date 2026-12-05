import { describe, expect, it } from "vitest";
import { CHECKLIST, checklistSchedules, GROUPS, nextMonday, spreadStart, suggestArea } from "./checklist";
import { validateRule, weekdayOf } from "./schedule";

const T = "2026-12-04"; // a Friday

describe("the checklist", () => {
  it("has unique keys, a known group and a valid rule for each", () => {
    expect(new Set(CHECKLIST.map((t) => t.key)).size).toBe(CHECKLIST.length);
    for (const t of CHECKLIST) expect(GROUPS.some((g) => g.key === t.group)).toBe(true);
    for (const t of checklistSchedules(
      CHECKLIST.map((x) => x.key),
      T,
      T,
    ))
      expect(validateRule(t.rule)).toBeNull();
  });

  it("finds the area by its words", () => {
    const areas = [
      { id: "1", name: "Main Kitchen" },
      { id: "2", name: "Cart Barn" },
    ];
    expect(suggestArea({ where: ["kitchen"] }, areas)).toBe("1");
    expect(suggestArea({ where: ["pool", "cart"] }, areas)).toBe("2");
    expect(suggestArea({ where: ["roof"] }, areas)).toBeNull();
  });
});

describe("spreading the dates", () => {
  it("starts on the next Monday", () => {
    expect(nextMonday(T)).toBe("2026-12-07");
    expect(nextMonday("2026-12-07")).toBe("2026-12-07");
  });

  it("puts weekly tasks across Monday to Friday", () => {
    expect([0, 1, 2, 3, 4, 5].map((i) => spreadStart("week", i, T))).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-07",
    ]);
  });

  it("puts the rest two working days apart, never on a weekend", () => {
    const d = [0, 1, 2, 3].map((i) => spreadStart("month", i, "2026-12-07"));
    expect(d).toEqual(["2026-12-07", "2026-12-09", "2026-12-11", "2026-12-15"]);
    expect(spreadStart("year", 0, "2026-12-05")).toBe("2026-12-07"); // a Saturday start moves to Monday
    for (const x of d) expect([0, 6]).not.toContain(weekdayOf(x));
  });
});

describe("checklistSchedules", () => {
  it("makes one recurring job per ticked task, in checklist order, ignoring unknown keys", () => {
    const s = checklistSchedules(["extinguishers", "hood-filters", "nope", "hood-duct"], "2026-12-07", T);
    expect(s.map((x) => x.key)).toEqual(["hood-filters", "extinguishers", "hood-duct"]);
    expect(s[0]).toMatchObject({ startOn: "2026-12-07", nextDueOn: "2026-12-07", rule: { freq: "week", every: 1 } });
    expect(s[2].rule).toMatchObject({ freq: "month", every: 3 });
    expect(s[2].details).toMatch(/outside company/);
  });

  it("never sets a first date in the past", () => {
    const s = checklistSchedules(["extinguishers"], "2026-11-02", T);
    expect(s[0].nextDueOn >= T).toBe(true);
  });
});
