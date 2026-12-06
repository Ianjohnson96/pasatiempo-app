import { describe, expect, it } from "vitest";
import { cronAuthorised } from "./cron-auth";

describe("cronAuthorised", () => {
  it("lets in the right bearer secret only", () => {
    expect(cronAuthorised("Bearer s3cret", "s3cret")).toBe(true);
    expect(cronAuthorised("Bearer s3cret!", "s3cret")).toBe(false);
    expect(cronAuthorised("Bearer wrong!", "s3cret")).toBe(false);
    expect(cronAuthorised("s3cret", "s3cret")).toBe(false);
    expect(cronAuthorised(null, "s3cret")).toBe(false);
  });

  it("fails closed when no secret is configured", () => {
    expect(cronAuthorised("Bearer ", "")).toBe(false);
    expect(cronAuthorised("Bearer undefined", undefined)).toBe(false);
  });
});
