import { describe, expect, it } from "vitest";
import {
  addDays,
  advance,
  describeRule,
  fromCompletion,
  isDue,
  nextOccurrence,
  occurrencesBetween,
  occursOn,
  projected,
  skipOne,
  validateRule,
  type RepeatRule,
} from "./schedule";

const cal = (r: Omit<RepeatRule, "basis">): RepeatRule => ({ ...r, basis: "calendar" });

describe("day arithmetic", () => {
  it("adds days across a month and a year end", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
});

describe("daily and weekly rules", () => {
  it("every 3 days", () => {
    const r = cal({ freq: "day", every: 3 });
    expect(occurrencesBetween(r, "2026-12-01", "2026-12-01", "2026-12-10")).toEqual(["2026-12-01", "2026-12-04", "2026-12-07", "2026-12-10"]);
  });

  it("every 2 weeks on the start date's weekday (the septic run)", () => {
    const r = cal({ freq: "week", every: 2 });
    // 2026-12-04 is a Friday
    expect(occurrencesBetween(r, "2026-12-04", "2026-12-01", "2027-01-10")).toEqual(["2026-12-04", "2026-12-18", "2027-01-01"]);
  });

  it("weekly on Monday and Thursday", () => {
    const r = cal({ freq: "week", every: 1, weekdays: [1, 4] });
    expect(occurrencesBetween(r, "2026-12-01", "2026-12-01", "2026-12-14")).toEqual(["2026-12-03", "2026-12-07", "2026-12-10", "2026-12-14"]);
  });

  it("every other week on Mon and Thu keeps both days in the same on-week", () => {
    const r = cal({ freq: "week", every: 2, weekdays: [1, 4] });
    // Starts Mon 2026-12-07: on-weeks are 7th and 21st.
    expect(occurrencesBetween(r, "2026-12-07", "2026-12-07", "2026-12-27")).toEqual(["2026-12-07", "2026-12-10", "2026-12-21", "2026-12-24"]);
  });
});

describe("monthly and yearly rules", () => {
  it("monthly on the 31st falls back to the month's last day", () => {
    const r = cal({ freq: "month", every: 1, monthMode: "day", monthDay: 31 });
    expect(occurrencesBetween(r, "2027-01-31", "2027-01-01", "2027-04-30")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });

  it("the last day of every month", () => {
    const r = cal({ freq: "month", every: 1, monthMode: "day", monthDay: -1 });
    expect(nextOccurrence(r, "2028-01-01", "2028-01-31")).toBe("2028-02-29");
  });

  it("every 3 months on the 1st", () => {
    const r = cal({ freq: "month", every: 3, monthMode: "day", monthDay: 1 });
    expect(occurrencesBetween(r, "2027-01-01", "2027-01-01", "2027-12-31")).toEqual(["2027-01-01", "2027-04-01", "2027-07-01", "2027-10-01"]);
  });

  it("the 2nd Tuesday of each month", () => {
    const r = cal({ freq: "month", every: 1, monthMode: "nth", nth: 2, nthWeekday: 2 });
    expect(occurrencesBetween(r, "2027-01-01", "2027-01-01", "2027-03-31")).toEqual(["2027-01-12", "2027-02-09", "2027-03-09"]);
  });

  it("the last Friday of each month", () => {
    const r = cal({ freq: "month", every: 1, monthMode: "nth", nth: -1, nthWeekday: 5 });
    expect(occurrencesBetween(r, "2027-01-01", "2027-01-01", "2027-02-28")).toEqual(["2027-01-29", "2027-02-26"]);
  });

  it("yearly on March 15", () => {
    const r = cal({ freq: "year", every: 1, monthMode: "day", month: 3, monthDay: 15 });
    expect(nextOccurrence(r, "2027-01-01", "2027-01-01")).toBe("2027-03-15");
    expect(nextOccurrence(r, "2027-01-01", "2027-03-15")).toBe("2028-03-15");
  });
});

describe("seasonal rules", () => {
  it("weekly, April to October only", () => {
    const r = cal({ freq: "week", every: 1, weekdays: [1], months: [4, 5, 6, 7, 8, 9, 10] });
    expect(nextOccurrence(r, "2026-10-01", "2026-10-26")).toBe("2027-04-05");
    expect(occursOn(r, "2026-10-01", "2026-11-02")).toBe(false);
  });
});

describe("the daily run", () => {
  const weekly: RepeatRule = cal({ freq: "week", every: 1 });

  it("is due on the day, or early by the lead days", () => {
    expect(isDue({ rule: weekly, startOn: "2026-12-04", nextDueOn: "2026-12-04", leadDays: 0, active: true }, "2026-12-04")).toBe(true);
    expect(isDue({ rule: weekly, startOn: "2026-12-04", nextDueOn: "2026-12-10", leadDays: 7, active: true }, "2026-12-03")).toBe(true);
    expect(isDue({ rule: weekly, startOn: "2026-12-04", nextDueOn: "2026-12-10", leadDays: 0, active: true }, "2026-12-03")).toBe(false);
    expect(isDue({ rule: weekly, startOn: "2026-12-04", nextDueOn: "2026-12-01", leadDays: 0, active: false }, "2026-12-04")).toBe(false);
  });

  it("moves one step on a normal day", () => {
    expect(advance({ rule: weekly, startOn: "2026-12-04", nextDueOn: "2026-12-04", leadDays: 0, active: true }, "2026-12-04")).toEqual({
      dueOn: "2026-12-04",
      nextDueOn: "2026-12-11",
    });
  });

  it("creates only the latest missed occurrence after an outage", () => {
    expect(advance({ rule: weekly, startOn: "2026-11-01", nextDueOn: "2026-11-01", leadDays: 0, active: true }, "2026-11-25")).toEqual({
      dueOn: "2026-11-22",
      nextDueOn: "2026-11-29",
    });
  });

  it("waits for completion on a from-completion schedule", () => {
    const r: RepeatRule = { freq: "week", every: 2, basis: "completion" };
    expect(advance({ rule: r, startOn: "2026-12-04", nextDueOn: "2026-12-04", leadDays: 0, active: true }, "2026-12-04")).toEqual({
      dueOn: "2026-12-04",
      nextDueOn: null,
    });
    // Done late, on the 9th: next is two weeks from then.
    expect(fromCompletion(r, "2026-12-09")).toEqual({ startOn: "2026-12-09", nextDueOn: "2026-12-23" });
  });

  it("projects upcoming dates for the calendar", () => {
    expect(projected({ rule: weekly, startOn: "2026-12-04", nextDueOn: "2026-12-11", leadDays: 0, active: true }, "2026-12-01", "2026-12-31")).toEqual([
      "2026-12-11",
      "2026-12-18",
      "2026-12-25",
    ]);
  });
});

describe("describing and checking rules", () => {
  it("reads naturally", () => {
    expect(describeRule(cal({ freq: "week", every: 2 }), "2026-12-04")).toBe("Every 2 weeks on Fri");
    expect(describeRule(cal({ freq: "week", every: 1, weekdays: [1, 4] }), "2026-12-04")).toBe("Weekly on Mon and Thu");
    expect(describeRule(cal({ freq: "month", every: 1, monthMode: "day", monthDay: -1 }), "2026-12-04")).toBe("Monthly on the last day");
    expect(describeRule(cal({ freq: "month", every: 3, monthMode: "nth", nth: 2, nthWeekday: 2 }), "2026-12-04")).toBe(
      "Every 3 months on the 2nd Tuesday",
    );
    expect(describeRule(cal({ freq: "week", every: 1, weekdays: [1], months: [4, 5, 6, 7, 8, 9, 10] }), "2026-12-04")).toBe("Weekly on Mon · Apr–Oct only");
    expect(describeRule({ freq: "day", every: 14, basis: "completion" }, "2026-12-04")).toBe("Every 14 days · counted from when it was last done");
  });

  it("rejects nonsense", () => {
    expect(validateRule(cal({ freq: "week", every: 0 }))).not.toBeNull();
    expect(validateRule(cal({ freq: "month", every: 1, monthDay: 40 }))).not.toBeNull();
    expect(validateRule(cal({ freq: "week", every: 2, weekdays: [1, 4] }))).toBeNull();
  });
});

describe("skipping one", () => {
  const weekly: RepeatRule = { freq: "week", every: 1, weekdays: [1], basis: "calendar" };

  it("a calendar job moves to the following date and stays in step", () => {
    const s = { rule: weekly, startOn: "2026-11-02", nextDueOn: "2026-12-07", leadDays: 3, active: true };
    expect(skipOne(s)).toEqual({ startOn: "2026-11-02", nextDueOn: "2026-12-14" });
  });

  it("a from-completion job counts one round on from the skipped date", () => {
    const rule: RepeatRule = { freq: "week", every: 2, basis: "completion" };
    const s = { rule, startOn: "2026-11-20", nextDueOn: "2026-12-04", leadDays: 0, active: true };
    expect(skipOne(s)).toEqual({ startOn: "2026-12-04", nextDueOn: "2026-12-18" });
  });

  it("has nothing to skip while it waits on the last one", () => {
    expect(skipOne({ rule: weekly, startOn: "2026-11-02", nextDueOn: null, leadDays: 0, active: true })).toBeNull();
  });
});
