import { describe, expect, it } from "vitest";
import { inLine, places, placeText, reorder } from "./queue";

const j = (id: string, queuePos: number | null, status: "open" | "in_progress" | "on_hold" | "done" = "open") => ({ id, queuePos, status });

describe("the team's queue", () => {
  it("lists jobs waiting to be started in order, leaving out started, done and unqueued ones", () => {
    const all = [j("c", 3), j("a", 1), j("x", null), j("b", 2, "in_progress"), j("d", 4, "done")];
    expect(inLine(all).map((w) => w.id)).toEqual(["a", "c"]);
    expect(places(all).get("c")).toBe(2);
    expect(places(all).get("b")).toBeUndefined();
  });

  it("closes gaps: a place is the rank, not the stored number", () => {
    expect(places([j("a", 2), j("b", 7)]).get("b")).toBe(2);
  });

  it("adds to the end, moves to next, up, down and out", () => {
    const line = ["a", "b", "c"];
    expect(reorder(line, "d", "add")).toEqual(["a", "b", "c", "d"]);
    expect(reorder(line, "b", "add")).toEqual(line);
    expect(reorder(line, "c", "next")).toEqual(["c", "a", "b"]);
    expect(reorder(line, "d", "next")).toEqual(["d", "a", "b", "c"]);
    expect(reorder(line, "b", "up")).toEqual(["b", "a", "c"]);
    expect(reorder(line, "a", "up")).toEqual(line);
    expect(reorder(line, "b", "down")).toEqual(["a", "c", "b"]);
    expect(reorder(line, "c", "down")).toEqual(line);
    expect(reorder(line, "b", "remove")).toEqual(["a", "c"]);
  });

  it("says the place the way people do", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(placeText)).toEqual([
      "Next up",
      "2nd in line",
      "3rd in line",
      "4th in line",
      "11th in line",
      "12th in line",
      "13th in line",
      "21st in line",
      "22nd in line",
    ]);
  });
});
