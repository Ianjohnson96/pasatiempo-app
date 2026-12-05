import { describe, expect, it } from "vitest";
import { manageUrl, signManageToken, verifyManageToken } from "./manage-link";

const S = "test-secret-0123456789abcdef";

describe("manage link tokens", () => {
  it("round-trips", () => expect(verifyManageToken(signManageToken("reg-1", S), S)).toBe("reg-1"));
  it("rejects a changed id", () => {
    const t = signManageToken("reg-1", S);
    expect(verifyManageToken(t.replace("reg-1", "reg-2"), S)).toBeNull();
  });
  it("rejects another secret", () => expect(verifyManageToken(signManageToken("reg-1", S), S + "x")).toBeNull());
  it("rejects a changed signature", () => {
    const t = signManageToken("reg-1", S);
    expect(verifyManageToken(t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"), S)).toBeNull();
  });
  it("rejects verifying with no secret", () => expect(verifyManageToken(signManageToken("reg-1", S), "")).toBeNull());
  it.each(["", "junk", "a.b.c", "reg-1."])("rejects %j", (t) => expect(verifyManageToken(t, S)).toBeNull());
  it("refuses to sign with no secret", () => expect(() => signManageToken("reg-1", "")).toThrow());
  it("builds the URL", () =>
    expect(manageUrl("https://x.test", "shootout", "reg-1", S)).toMatch(
      /^https:\/\/x\.test\/events\/e\/shootout\/manage\?t=reg-1\./,
    ));
});
