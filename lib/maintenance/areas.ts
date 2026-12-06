import type { Area, AreaGroup } from "./types";

// Groups of areas (Outside services, Golf shop, Hollins House...) and the
// areas in them: ordering, new keys, what an admin may delete. Pure and tested
// (areas.test.ts); the database work is in actions.ts and data.ts.

export interface GroupWithAreas {
  group: AreaGroup;
  areas: Area[];
}

/**
 * Areas under their groups, groups in their order and areas in theirs. Pass
 * every group to keep the empty ones (Settings); leave it out and the groups
 * come from the areas themselves, so a picker never shows an empty heading.
 */
export function groupAreas(areas: readonly Area[], groups?: readonly AreaGroup[]): GroupWithAreas[] {
  const byKey = new Map<string, AreaGroup>();
  for (const g of groups ?? []) byKey.set(g.key, g);
  for (const a of areas) if (!byKey.has(a.department)) byKey.set(a.department, { key: a.department, label: a.group || a.department, sort: a.groupSort ?? 0 });
  const list = [...byKey.values()].sort((x, y) => x.sort - y.sort || x.label.localeCompare(y.label));
  return list
    .map((group) => ({
      group,
      areas: areas.filter((a) => a.department === group.key).sort((x, y) => x.sort - y.sort || x.name.localeCompare(y.name)),
    }))
    .filter((g) => groups || g.areas.length > 0);
}

/** The label of a group key, from the areas in it; null if no area has it. */
export function groupLabel(areas: readonly Area[], key: string): string | null {
  return areas.find((a) => a.department === key)?.group ?? null;
}

/** A short, stable key for a new group from its name, not clashing with any taken. */
export function groupKey(label: string, taken: readonly string[]): string {
  const base =
    label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "group";
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`;
}

/** Where a new area goes in its group: after the last one. */
export function nextSort(sorts: readonly number[]): number {
  return sorts.length ? Math.max(...sorts) + 10 : 10;
}

/**
 * Move one item up or down a list ordered by sort. Returns the sorts to write
 * (only the rows that change), or none when it's already at that end.
 */
export function moveSorted<T extends { sort: number }>(list: readonly T[], index: number, dir: "up" | "down", key: (t: T) => string): { key: string; sort: number }[] {
  const ordered = [...list];
  const to = dir === "up" ? index - 1 : index + 1;
  if (index < 0 || index >= ordered.length || to < 0 || to >= ordered.length) return [];
  [ordered[index], ordered[to]] = [ordered[to], ordered[index]];
  // Renumber in tens so ties and gaps from older rows can't stop a move.
  const out: { key: string; sort: number }[] = [];
  ordered.forEach((t, i) => {
    const sort = (i + 1) * 10;
    if (t.sort !== sort) out.push({ key: key(t), sort });
  });
  return out;
}

export interface AreaUse {
  jobs: number;
  items: number;
  schedules: number;
}

/** An area can only be deleted if nothing points at it; otherwise it's hidden. */
export function canDeleteArea(use: AreaUse | undefined): boolean {
  return !use || use.jobs + use.items + use.schedules === 0;
}

/** "3 jobs and 1 piece of equipment": why an area can't be deleted. */
export function describeUse(use: AreaUse): string {
  const parts: string[] = [];
  if (use.jobs) parts.push(`${use.jobs} job${use.jobs === 1 ? "" : "s"}`);
  if (use.items) parts.push(`${use.items} piece${use.items === 1 ? "" : "s"} of equipment`);
  if (use.schedules) parts.push(`${use.schedules} recurring job${use.schedules === 1 ? "" : "s"}`);
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
