import { describe, expect, it } from "vitest";
import { SIGNIN_MAX_FAILURES, SIGNIN_WINDOW_MS, canAttemptSignIn } from "./signin-limit";

describe("canAttemptSignIn", () => {
  it("allows an attempt under the limit", () => {
    expect(canAttemptSignIn({ failedCount: 0, readFailed: false })).toBe(true);
    expect(canAttemptSignIn({ failedCount: SIGNIN_MAX_FAILURES - 1, readFailed: false })).toBe(true);
  });
  it("blocks at and over the limit", () => {
    expect(canAttemptSignIn({ failedCount: SIGNIN_MAX_FAILURES, readFailed: false })).toBe(false);
    expect(canAttemptSignIn({ failedCount: SIGNIN_MAX_FAILURES + 5, readFailed: false })).toBe(false);
  });
  it("fails closed when the count read failed", () => {
    expect(canAttemptSignIn({ failedCount: 0, readFailed: true })).toBe(false);
  });
  it("uses 10 tries in 15 minutes", () => {
    expect(SIGNIN_MAX_FAILURES).toBe(10);
    expect(SIGNIN_WINDOW_MS).toBe(15 * 60 * 1000);
  });
});
