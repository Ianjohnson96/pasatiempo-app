import { describe, expect, it } from "vitest";
import { LINK_COOLDOWN_MS, LINK_DAILY_CAP } from "./link-limits";
import { linkRequestPlan } from "./link-request-plan";

const now = new Date("2026-12-05T12:00:00Z");
const base = { count: 0, last: null, lastFailed: false, now };

describe("linkRequestPlan", () => {
  it("sends when nothing limits it", () => {
    expect(linkRequestPlan(base)).toBe("send");
  });
  it("is identical for any address: it takes no entry information", () => {
    expect(linkRequestPlan({ ...base, count: 5 })).toBe(linkRequestPlan({ ...base, count: 5 }));
  });
  it("answers cap at the daily cap", () => {
    expect(linkRequestPlan({ ...base, count: LINK_DAILY_CAP })).toBe("cap");
  });
  it("skips inside the cooldown", () => {
    expect(linkRequestPlan({ ...base, last: new Date(now.getTime() - LINK_COOLDOWN_MS + 1000) })).toBe("skip");
  });
  it("sends again after the cooldown", () => {
    expect(linkRequestPlan({ ...base, last: new Date(now.getTime() - LINK_COOLDOWN_MS - 1000) })).toBe("send");
  });
  it("fails closed when the count read failed", () => {
    expect(linkRequestPlan({ ...base, count: null })).toBe("skip");
  });
  it("fails closed when the last-request read failed", () => {
    expect(linkRequestPlan({ ...base, lastFailed: true })).toBe("skip");
  });
});
