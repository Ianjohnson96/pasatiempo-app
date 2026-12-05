import { describe, expect, it } from "vitest";
import { passwordErrorText, signInErrorText } from "./auth-messages";

describe("signInErrorText", () => {
  it("says the email and password don't match for bad credentials", () => {
    expect(signInErrorText({ code: "invalid_credentials", status: 400, message: "Invalid login credentials" })).toBe(
      "That email and password don't match. Try again, or reset your password below.",
    );
  });

  it("recognises bad credentials by message when there is no code", () => {
    expect(signInErrorText({ status: 400, message: "Invalid login credentials" })).toMatch(/don't match/);
  });

  it("explains an unfinished invite", () => {
    expect(signInErrorText({ code: "email_not_confirmed", status: 400 })).toMatch(/invite/);
  });

  it("asks them to wait when rate limited", () => {
    expect(signInErrorText({ status: 429 })).toMatch(/^Too many tries/);
    expect(signInErrorText({ code: "over_request_rate_limit", status: 400 })).toMatch(/^Too many tries/);
  });

  it("blames the connection when there is no status", () => {
    expect(signInErrorText({ message: "Failed to fetch" })).toMatch(/^Couldn't reach/);
  });

  it("never shows Supabase's raw text otherwise", () => {
    const text = signInErrorText({ code: "unexpected_failure", status: 500, message: "Database error querying schema" });
    expect(text).not.toMatch(/Database/);
    expect(text).toMatch(/^Couldn't sign you in/);
    expect(signInErrorText(null)).toMatch(/^Couldn't sign you in/);
  });
});

describe("passwordErrorText", () => {
  it("handles the same password", () => {
    expect(passwordErrorText({ code: "same_password", status: 422 })).toMatch(/current password/);
  });

  it("handles a weak password", () => {
    expect(passwordErrorText({ code: "weak_password", status: 422 })).toMatch(/longer/);
  });

  it("treats an expired session as needing a new link", () => {
    expect(passwordErrorText({ code: "session_not_found", status: 403 })).toMatch(/sign in again/);
  });

  it("falls back to a plain message", () => {
    expect(passwordErrorText({ status: 500, message: "boom" })).toMatch(/^Couldn't save/);
  });
});
