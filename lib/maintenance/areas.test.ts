import { describe, expect, it } from "vitest";
import { canDeleteArea, groupAreas, groupKey, groupLabel, moveSorted, nextSort, describeUse } from "./areas";
import type { Area, AreaGroup } from "./types";

const area = (name: string, department: string, sort: number, group: string, groupSort: number, active = true): Area => ({
  id: name,
  name,
  department,
  group,
  groupSort,
  sort,
  active,
});

const groups: AreaGroup[] = [
  { key: "shop", label: "Golf shop", sort: 20 },
  { key: "outside", label: "Outside services", sort: 10 },
  { key: "hollins", label: "Hollins House", sort: 40 },
  { key: "empty", label: "Empty one", sort: 50 },
];

const areas: Area[] = [
  area("Taproom", "hollins", 180, "Hollins House", 40),
  area("Kitchen", "hollins", 170, "Hollins House", 40),
  area("Golf shop", "shop", 50, "Golf shop", 20),
  area("Cart barn", "outside", 10, "Outside services", 10),
];

describe("groupAreas", () => {
  it("orders groups by their sort and areas by theirs", () => {
    const out = groupAreas(areas, groups);
    expect(out.map((g) => g.group.key)).toEqual(["outside", "shop", "hollins", "empty"]);
    expect(out[2].areas.map((a) => a.name)).toEqual(["Kitchen", "Taproom"]);
  });

  it("keeps empty groups only when given the groups (Settings)", () => {
    expect(groupAreas(areas, groups).at(-1)).toEqual({ group: groups[3], areas: [] });
    expect(groupAreas(areas).map((g) => g.group.label)).toEqual(["Outside services", "Golf shop", "Hollins House"]);
  });

  it("still shows an area whose group isn't in the list", () => {
    const out = groupAreas([area("Shed", "new", 10, "New place", 60)], groups);
    expect(out.at(-1)?.group).toEqual({ key: "new", label: "New place", sort: 60 });
  });
});

describe("groupLabel", () => {
  it("names a group from its areas", () => {
    expect(groupLabel(areas, "hollins")).toBe("Hollins House");
    expect(groupLabel(areas, "nope")).toBeNull();
  });
});

describe("groupKey", () => {
  it("makes a short key from the name", () => {
    expect(groupKey("Hollins House", [])).toBe("hollins-house");
    expect(groupKey("Clubhouse & F&B", [])).toBe("clubhouse-and-f-and-b");
    expect(groupKey("Café terrace", [])).toBe("cafe-terrace");
  });

  it("never reuses a key that's taken", () => {
    expect(groupKey("Halfway House", ["halfway-house", "halfway-house-2"])).toBe("halfway-house-3");
  });

  it("copes with a name that has no letters", () => {
    expect(groupKey("!!!", [])).toBe("group");
  });
});

describe("nextSort", () => {
  it("goes after the last, or starts at 10", () => {
    expect(nextSort([170, 230, 180])).toBe(240);
    expect(nextSort([])).toBe(10);
  });
});

describe("moveSorted", () => {
  const list = [
    { k: "a", sort: 10 },
    { k: "b", sort: 20 },
    { k: "c", sort: 30 },
  ];
  const key = (t: { k: string }) => t.k;

  it("swaps with the neighbour and writes only what changed", () => {
    expect(moveSorted(list, 2, "up", key)).toEqual([
      { key: "c", sort: 20 },
      { key: "b", sort: 30 },
    ]);
  });

  it("does nothing at either end", () => {
    expect(moveSorted(list, 0, "up", key)).toEqual([]);
    expect(moveSorted(list, 2, "down", key)).toEqual([]);
    expect(moveSorted(list, -1, "down", key)).toEqual([]);
  });

  it("untangles ties so the move still happens", () => {
    const tied = [
      { k: "a", sort: 0 },
      { k: "b", sort: 0 },
    ];
    expect(moveSorted(tied, 0, "down", key)).toEqual([
      { key: "b", sort: 10 },
      { key: "a", sort: 20 },
    ]);
  });
});

describe("canDeleteArea and describeUse", () => {
  it("only an unused area can be deleted", () => {
    expect(canDeleteArea(undefined)).toBe(true);
    expect(canDeleteArea({ jobs: 0, items: 0, schedules: 0 })).toBe(true);
    expect(canDeleteArea({ jobs: 1, items: 0, schedules: 0 })).toBe(false);
  });

  it("says what's using it", () => {
    expect(describeUse({ jobs: 1, items: 0, schedules: 0 })).toBe("1 job");
    expect(describeUse({ jobs: 3, items: 1, schedules: 2 })).toBe("3 jobs, 1 piece of equipment and 2 recurring jobs");
    expect(describeUse({ jobs: 0, items: 2, schedules: 1 })).toBe("2 pieces of equipment and 1 recurring job");
  });
});
