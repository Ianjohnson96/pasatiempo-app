import { describe, expect, it } from "vitest";
import { linkRequestDecision } from "./link-limits";

const now = new Date("2026-12-04T18:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms);

describe("linkRequestDecision", () => {
  it("sends the first time", () =>
    expect(linkRequestDecision({ lastForThisEmailAndEvent: null, sentInLast24h: 0, now })).toBe("send"));
  it("holds within 10 minutes", () =>
    expect(linkRequestDecision({ lastForThisEmailAndEvent: ago(599_000), sentInLast24h: 0, now })).toBe("cooldown"));
  it("sends after 10 minutes", () =>
    expect(linkRequestDecision({ lastForThisEmailAndEvent: ago(600_000), sentInLast24h: 0, now })).toBe("send"));
  it("stops at the daily cap", () =>
    expect(linkRequestDecision({ lastForThisEmailAndEvent: null, sentInLast24h: 60, now })).toBe("cap"));
  it("sends just under the cap", () =>
    expect(linkRequestDecision({ lastForThisEmailAndEvent: null, sentInLast24h: 59, now })).toBe("send"));
});
