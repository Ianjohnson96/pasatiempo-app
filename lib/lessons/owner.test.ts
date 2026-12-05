import { describe, expect, it } from "vitest";
import { isLessonOwnerEmail, lessonAlias } from "./owner";

describe("lessonAlias", () => {
  it("adds +lessons to the local part, trimmed and lower-cased", () => {
    expect(lessonAlias("Ian@Pasatiempo.com ")).toBe("ian+lessons@pasatiempo.com");
  });
  it("keeps an existing plus tag", () => {
    expect(lessonAlias("a+b@x.test")).toBe("a+b+lessons@x.test");
  });
  it("throws on something that is not an email", () => {
    expect(() => lessonAlias("nope")).toThrow();
  });
});

describe("isLessonOwnerEmail", () => {
  it("matches ignoring case and spaces", () => {
    expect(isLessonOwnerEmail(" IAN@pasatiempo.com", "ian@pasatiempo.com")).toBe(true);
  });
  it("rejects a different address", () => {
    expect(isLessonOwnerEmail("other@pasatiempo.com", "ian@pasatiempo.com")).toBe(false);
  });
  it("rejects everything when no owner is configured", () => {
    expect(isLessonOwnerEmail("ian@pasatiempo.com", undefined)).toBe(false);
  });
});
