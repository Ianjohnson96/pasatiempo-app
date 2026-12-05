import { describe, expect, it } from "vitest";
import { resolveManaged } from "./managed";

const reg = { event_id: "e1", status: "confirmed" };
const event = { id: "e1", slug: "spring-open" };
const base = { tokenRegId: "r1", reg, event, slug: "spring-open" };

describe("resolveManaged", () => {
  it("rejects a token that does not verify", () => {
    expect(resolveManaged({ ...base, tokenRegId: null })).toBe("bad-link");
  });
  it("treats a missing registration as inactive", () => {
    expect(resolveManaged({ ...base, reg: null })).toBe("inactive");
  });
  it("treats a cancelled registration as inactive", () => {
    expect(resolveManaged({ ...base, reg: { ...reg, status: "cancelled" } })).toBe("inactive");
  });
  it("treats a missing event as inactive", () => {
    expect(resolveManaged({ ...base, event: null })).toBe("inactive");
  });
  it("rejects a link used on another event's slug", () => {
    expect(resolveManaged({ ...base, slug: "other" })).toBe("mismatch");
  });
  it("rejects a registration that belongs to another event", () => {
    expect(resolveManaged({ ...base, reg: { ...reg, event_id: "e2" } })).toBe("mismatch");
  });
  it("accepts a genuine, active entry on its own event", () => {
    expect(resolveManaged(base)).toBe("ok");
  });
});
