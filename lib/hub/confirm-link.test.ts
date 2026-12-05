import { describe, expect, it } from "vitest";
import { confirmDestination, isLessonRecoveryLink, parseConfirmParams } from "./confirm-link";

const HASH = "pkce_0123456789abcdef";

describe("parseConfirmParams", () => {
  it("reads a token-hash link", () => {
    expect(parseConfirmParams({ token_hash: HASH, type: "recovery" })).toEqual({ kind: "otp", tokenHash: HASH, type: "recovery" });
    expect(parseConfirmParams({ token_hash: HASH, type: "invite" })).toEqual({ kind: "otp", tokenHash: HASH, type: "invite" });
  });

  it("reads a code link", () => {
    expect(parseConfirmParams({ code: "abc12345-code" })).toEqual({ kind: "code", code: "abc12345-code" });
  });

  it("refuses a missing, odd or oversized link", () => {
    expect(parseConfirmParams({})).toBeNull();
    expect(parseConfirmParams({ token_hash: HASH })).toBeNull();
    expect(parseConfirmParams({ token_hash: HASH, type: "phone_change" })).toBeNull();
    expect(parseConfirmParams({ token_hash: "short", type: "recovery" })).toBeNull();
    expect(parseConfirmParams({ token_hash: "x".repeat(201), type: "recovery" })).toBeNull();
    expect(parseConfirmParams({ code: "y".repeat(201) })).toBeNull();
  });

  it("takes the first value when a parameter repeats", () => {
    expect(parseConfirmParams({ token_hash: [HASH, "other"], type: ["recovery"] })).toEqual({ kind: "otp", tokenHash: HASH, type: "recovery" });
  });
});

describe("confirmDestination", () => {
  it("sends a reset to set a new password", () => {
    expect(confirmDestination({ ok: true, next: null, type: "recovery" })).toBe("/account/password?reset=1");
  });

  it("sends an invite to choose a password", () => {
    expect(confirmDestination({ ok: true, next: null, type: "invite" })).toBe("/account/password?reset=invite");
  });

  it("honours a safe next page", () => {
    expect(confirmDestination({ ok: true, next: "/admin/fix-me", type: "magiclink" })).toBe("/admin/fix-me");
  });

  it("ignores an unsafe next page", () => {
    expect(confirmDestination({ ok: true, next: "https://evil.test/", type: "recovery" })).toBe("/account/password?reset=1");
    expect(confirmDestination({ ok: true, next: "//evil.test", type: "recovery" })).toBe("/account/password?reset=1");
  });

  it("sends a spent or broken link back to sign in", () => {
    expect(confirmDestination({ ok: false, next: "/admin", type: "recovery" })).toBe("/login?reset=expired");
  });
});

describe("isLessonRecoveryLink", () => {
  it("accepts only a recovery link with a plausible token", () => {
    expect(isLessonRecoveryLink("recovery", HASH)).toBe(true);
    expect(isLessonRecoveryLink("invite", HASH)).toBe(false);
    expect(isLessonRecoveryLink("recovery", "short")).toBe(false);
    expect(isLessonRecoveryLink("recovery", undefined)).toBe(false);
    expect(isLessonRecoveryLink(["recovery"], [HASH])).toBe(true);
  });
});
