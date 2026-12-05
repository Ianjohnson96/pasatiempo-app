import { describe, it, expect } from "vitest";
import { caddieSwitchApplies, caddieOnFrom } from "./caddie-switch";

describe("caddieSwitchApplies", () => {
  it.each(["/caddie", "/caddie/availability", "/caddie/join/abc", "/admin/caddie", "/admin/caddie/roster"])("covers %s", (p) =>
    expect(caddieSwitchApplies(p)).toBe(true));
  it.each(["/caddie/texts", "/caddies", "/admin", "/admin/events", "/api/caddie/sms"])("leaves %s alone", (p) =>
    expect(caddieSwitchApplies(p)).toBe(false));
});
describe("caddieOnFrom (fails closed)", () => {
  it("is off with no rows", () => expect(caddieOnFrom([])).toBe(false));
  it("is off when the table can't be read", () => expect(caddieOnFrom(null)).toBe(false));
  it("is off when the row says off", () => expect(caddieOnFrom([{ key: "caddie", enabled: false }])).toBe(false));
  it("is on only with an explicit on row", () => expect(caddieOnFrom([{ key: "caddie", enabled: true }])).toBe(true));
});
