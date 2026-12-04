import { describe, expect, it } from "vitest";
import { guessMapping, parseTable, toIsoDate, toRecords } from "./csv";

describe("reading a spreadsheet", () => {
  it("handles commas inside quotes and blank lines", () => {
    expect(parseTable('Name,Area\n"Ice machine, bar",Bar\n\nCart 42,Cart barn\n')).toEqual([
      ["Name", "Area"],
      ["Ice machine, bar", "Bar"],
      ["Cart 42", "Cart barn"],
    ]);
  });

  it("reads tab-separated text pasted from Excel", () => {
    expect(parseTable("Name\tCart #\nCart\t42")).toEqual([
      ["Name", "Cart #"],
      ["Cart", "42"],
    ]);
  });

  it("guesses columns from common headers", () => {
    const m = guessMapping(["Equipment", "Location", "Cart No", "Brand", "S/N", "Warranty Expires", "Vendor", "Vendor Phone"]);
    expect(m).toMatchObject({ name: 0, area: 1, tag: 2, make: 3, serial: 4, warrantyEndsOn: 5, vendorName: 6, vendorPhone: 7 });
  });

  it("turns dates into ISO and skips rows with no name", () => {
    expect(toIsoDate("3/5/2027")).toBe("2027-03-05");
    expect(toIsoDate("12/31/27")).toBe("2027-12-31");
    expect(toIsoDate("nope")).toBe("");
    const rows = parseTable("Name,Warranty\nCart 1,1/2/2028\n,1/1/2028");
    expect(toRecords(rows, { name: 0, warrantyEndsOn: 1 }, true)).toEqual([{ name: "Cart 1", warrantyEndsOn: "2028-01-02" }]);
  });
});
