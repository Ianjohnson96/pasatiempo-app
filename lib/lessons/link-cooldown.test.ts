import { describe, expect, it } from "vitest";
import { LINK_COOLDOWN_MS, shouldSendLink } from "./link-cooldown";

const now = new Date("2026-12-05T12:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

describe("shouldSendLink", () => {
  it("sends when no link has ever been sent", () => {
    expect(shouldSendLink({ lastSentAt: null, readFailed: false, now })).toBe(true);
  });
  it("skips when the last link is newer than 10 minutes", () => {
    expect(shouldSendLink({ lastSentAt: ago(60_000), readFailed: false, now })).toBe(false);
  });
  it("sends once the last link is 10 minutes old or older", () => {
    expect(shouldSendLink({ lastSentAt: ago(LINK_COOLDOWN_MS), readFailed: false, now })).toBe(true);
    expect(shouldSendLink({ lastSentAt: ago(LINK_COOLDOWN_MS + 1), readFailed: false, now })).toBe(true);
  });
  it("fails closed when the read failed", () => {
    expect(shouldSendLink({ lastSentAt: null, readFailed: true, now })).toBe(false);
  });
  it("fails closed on an unreadable timestamp", () => {
    expect(shouldSendLink({ lastSentAt: "garbage", readFailed: false, now })).toBe(false);
  });
});
