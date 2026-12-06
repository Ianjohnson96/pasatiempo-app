import { describe, expect, it } from "vitest";
import { allRows } from "./all-rows";

function table(n: number) {
  const rows = Array.from({ length: n }, (_, i) => ({ id: i }));
  const calls: [number, number][] = [];
  const page = (from: number, to: number) => {
    calls.push([from, to]);
    return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
  };
  return { page, calls };
}

describe("allRows", () => {
  it("reads past the first page", async () => {
    const t = table(2501);
    const { data, error } = await allRows(t.page, 1000);
    expect(error).toBeNull();
    expect(data).toHaveLength(2501);
    expect(t.calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("asks once more when the last page is exactly full", async () => {
    const t = table(2000);
    const { data } = await allRows(t.page, 1000);
    expect(data).toHaveLength(2000);
    expect(t.calls).toHaveLength(3);
  });

  it("passes an error back with what it had", async () => {
    let n = 0;
    const { data, error } = await allRows(
      (from) =>
        Promise.resolve(
          n++ === 0
            ? { data: Array.from({ length: 2 }, (_, i) => ({ id: from + i })), error: null }
            : { data: null, error: { message: "boom" } },
        ),
      2,
    );
    expect(error?.message).toBe("boom");
    expect(data).toHaveLength(2);
  });
});
