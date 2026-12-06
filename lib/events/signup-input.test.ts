import { describe, expect, it } from "vitest";
import { cleanGuestNames, cleanText, guestProblem, tooManySignups, SIGNUPS_PER_EMAIL_PER_HOUR } from "./signup-input";

describe("cleanText", () => {
  it("trims, cuts and survives non-strings", () => {
    expect(cleanText("  Ann  ", 10)).toBe("Ann");
    expect(cleanText("x".repeat(500), 120)).toHaveLength(120);
    expect(cleanText(undefined, 10)).toBe("");
    expect(cleanText({ a: 1 }, 40)).toBe("[object Object]");
  });
});

describe("cleanGuestNames", () => {
  it("keeps one name per guest", () => {
    expect(cleanGuestNames([" Bo ", "", "Cy", "Di"], 3)).toEqual(["Bo", "Cy"]);
    expect(cleanGuestNames(["Bo"], 1)).toEqual([]);
    expect(cleanGuestNames("Bo", 3)).toEqual([]);
  });
});

describe("guestProblem", () => {
  it("holds a public sign-up to the event's guest rules", () => {
    expect(guestProblem({ allowGuests: false, maxGuests: null }, 1)).toBeNull();
    expect(guestProblem({ allowGuests: false, maxGuests: null }, 2)).toMatch(/aren't allowed/);
    expect(guestProblem({ allowGuests: true, maxGuests: 3 }, 4)).toBeNull();
    expect(guestProblem({ allowGuests: true, maxGuests: 3 }, 500)).toMatch(/at most 3/);
    expect(guestProblem({ allowGuests: true, maxGuests: null }, 6)).toBeNull();
  });
});

describe("tooManySignups", () => {
  it("stops an address after the hourly limit", () => {
    expect(tooManySignups(0)).toBe(false);
    expect(tooManySignups(SIGNUPS_PER_EMAIL_PER_HOUR - 1)).toBe(false);
    expect(tooManySignups(SIGNUPS_PER_EMAIL_PER_HOUR)).toBe(true);
  });
});
