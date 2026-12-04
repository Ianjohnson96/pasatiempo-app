import { describe, expect, it } from "vitest";
import { whenDate } from "./when";

describe("the reporter's when", () => {
  const thu = "2026-12-03"; // a Thursday

  it("gives today and tomorrow", () => {
    expect(whenDate("today", thu)).toBe(thu);
    expect(whenDate("tomorrow", thu)).toBe("2026-12-04");
  });

  it("puts 'before the weekend' on the coming Friday", () => {
    expect(whenDate("weekend", thu)).toBe("2026-12-04");
    expect(whenDate("weekend", "2026-11-30")).toBe("2026-12-04"); // Monday
  });

  it("rolls to next Friday from Friday, Saturday or Sunday", () => {
    expect(whenDate("weekend", "2026-12-04")).toBe("2026-12-11");
    expect(whenDate("weekend", "2026-12-05")).toBe("2026-12-11");
    expect(whenDate("weekend", "2026-12-06")).toBe("2026-12-11");
  });

  it("leaves no rush and a picked date to the caller", () => {
    expect(whenDate("none", thu)).toBeNull();
    expect(whenDate("date", thu)).toBeNull();
  });
});
