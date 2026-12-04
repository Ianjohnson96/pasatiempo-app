import { describe, expect, it } from "vitest";
import { confirmLink, confirmRedirect, linkTypeFor } from "./signin";

describe("sign-in links", () => {
  it("invites people with no sign-in and resets people who have one", () => {
    expect(linkTypeFor(false)).toBe("invite");
    expect(linkTypeFor(true)).toBe("recovery");
  });

  it("builds the /auth/confirm link with the token hash, type and next page", () => {
    const link = new URL(confirmLink("https://pasatiempo-app.vercel.app/", "abc123", "invite"));
    expect(link.origin + link.pathname).toBe("https://pasatiempo-app.vercel.app/auth/confirm");
    expect(link.searchParams.get("token_hash")).toBe("abc123");
    expect(link.searchParams.get("type")).toBe("invite");
    expect(link.searchParams.get("next")).toBe("/account/password");
  });

  it("escapes the token hash", () => {
    const link = new URL(confirmLink("https://x.test", "a&b=c", "recovery"));
    expect(link.searchParams.get("token_hash")).toBe("a&b=c");
    expect(link.searchParams.get("type")).toBe("recovery");
  });

  it("points the email invite at /auth/confirm", () => {
    expect(confirmRedirect("https://x.test/")).toBe("https://x.test/auth/confirm?next=/account/password");
  });
});
