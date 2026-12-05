// "Start from a checklist": common preventive upkeep for a club's buildings,
// kitchen, carts and shop, grouped by how often it comes round. Patrick
// ticks what applies, checks where each happens, and every ticked task
// becomes a recurring job (maintenance.schedules) in one go.
//
// A starting point, not the rules: the equipment's manuals, the insurer, the
// fire marshal and the health department set what actually applies, and win
// wherever they differ. Pure and tested (checklist.test.ts).

import { addDays, nextOccurrence, weekdayOf, type RepeatRule } from "./schedule";
import type { Area, Priority } from "./types";

export const GROUPS = [
  { key: "week", label: "Every week" },
  { key: "month", label: "Every month" },
  { key: "quarter", label: "Every 3 months" },
  { key: "half", label: "Every 6 months" },
  { key: "year", label: "Every year" },
] as const;
export type Group = (typeof GROUPS)[number]["key"];

export const GROUP_RULE: Record<Group, RepeatRule> = {
  week: { freq: "week", every: 1, basis: "calendar" },
  month: { freq: "month", every: 1, monthMode: "day", basis: "calendar" },
  quarter: { freq: "month", every: 3, monthMode: "day", basis: "calendar" },
  half: { freq: "month", every: 6, monthMode: "day", basis: "calendar" },
  year: { freq: "year", every: 1, monthMode: "day", basis: "calendar" },
};

export interface ChecklistTask {
  key: string;
  group: Group;
  title: string;
  details: string;
  /** Words to find the area it happens in among the club's areas ("kitchen", "cart"). */
  where: string[];
  priority: Priority;
  /** Usually done by an outside company: says so in the details. */
  vendor?: boolean;
}

export const CHECKLIST: ChecklistTask[] = [
  // ---- every week
  {
    key: "hood-filters",
    group: "week",
    title: "Clean the kitchen hood filters",
    details: "Pull, soak and degrease the baffle filters. Busy weeks may need it twice.",
    where: ["kitchen"],
    priority: "normal",
  },
  {
    key: "grease-trap",
    group: "week",
    title: "Check the grease trap level",
    details: "Note the level; book a pump-out before it's over a quarter full.",
    where: ["kitchen"],
    priority: "normal",
  },
  {
    key: "cart-chargers",
    group: "week",
    title: "Cart barn: chargers, cords and battery water",
    details: "Look for frayed cords and loose plugs; top up lead-acid batteries with distilled water after charging.",
    where: ["cart"],
    priority: "normal",
  },
  {
    key: "locker-walk",
    group: "week",
    title: "Locker rooms: leaks, lights and fixtures",
    details: "Run each tap and flush, check for drips, dead lights, loose hooks and stall doors.",
    where: ["locker", "restroom", "clubhouse"],
    priority: "low",
  },
  {
    key: "ice-check",
    group: "week",
    title: "Ice machines: output, drain and bin",
    details: "Check it's making ice, the drain is clear and the bin is clean and dry underneath.",
    where: ["bar", "kitchen"],
    priority: "normal",
  },
  // ---- every month
  {
    key: "extinguishers",
    group: "month",
    title: "Fire extinguishers: in place, charged, tagged",
    details: "Each one where it belongs, gauge in the green, pin and tag on, nothing blocking it. Initial the tag.",
    where: ["clubhouse"],
    priority: "high",
  },
  {
    key: "exit-lights",
    group: "month",
    title: "Test the emergency and exit lights",
    details: "Press test on each unit for 30 seconds. Replace dead bulbs or batteries.",
    where: ["clubhouse"],
    priority: "high",
  },
  {
    key: "hvac-filters",
    group: "month",
    title: "HVAC: check and change the air filters",
    details: "Change any that are grey. Note the size on the unit for next time.",
    where: ["clubhouse", "mechanical"],
    priority: "normal",
  },
  {
    key: "coils",
    group: "month",
    title: "Clean condenser coils on reach-ins and ice machines",
    details: "Brush and vacuum the coils; grease and lint make the compressors run hot.",
    where: ["kitchen", "bar"],
    priority: "normal",
  },
  {
    key: "floor-drains",
    group: "month",
    title: "Flush floor drains and floor sinks",
    details: "Kitchen, bar and locker rooms. Pour water in rarely used drains so the trap doesn't dry out and smell.",
    where: ["kitchen", "locker"],
    priority: "low",
  },
  {
    key: "pos-check",
    group: "month",
    title: "Golf shop: card readers, POS and printers",
    details: "Run a test sale, clean the card readers, check receipt and label printers and spare paper.",
    where: ["shop", "pro"],
    priority: "normal",
  },
  {
    key: "range-picker",
    group: "month",
    title: "Range: ball picker and dispenser",
    details: "Grease the picker, check the gangs and tires; clear jams and test the dispenser's card reader.",
    where: ["range"],
    priority: "normal",
  },
  // ---- every 3 months
  {
    key: "ice-sanitize",
    group: "quarter",
    title: "Ice machines: clean and sanitize",
    details: "Descale and sanitize to the maker's instructions; change the water filter if due.",
    where: ["kitchen", "bar"],
    priority: "normal",
  },
  {
    key: "gutters",
    group: "quarter",
    title: "Clear roof drains and gutters",
    details: "Before and after the rains especially. Check downspouts run clear.",
    where: ["clubhouse", "building"],
    priority: "normal",
  },
  {
    key: "hood-duct",
    group: "quarter",
    title: "Kitchen hood and duct cleaning",
    details: "Professional cleaning of the hood, ducts and fan. Keep the certificate sticker current.",
    where: ["kitchen"],
    priority: "normal",
    vendor: true,
  },
  {
    key: "cart-service",
    group: "quarter",
    title: "Cart fleet: tires, brakes, lights and horns",
    details: "Go through the fleet; take any with problems out of service and report each as its own job.",
    where: ["cart"],
    priority: "normal",
  },
  {
    key: "pool-equipment",
    group: "quarter",
    title: "Pool and spa: pumps, motors and filters",
    details: "Listen for bearings, check seals for leaks, backwash or clean the filters.",
    where: ["pool", "spa"],
    priority: "normal",
  },
  // ---- every 6 months
  {
    key: "hvac-service",
    group: "half",
    title: "HVAC service before summer and winter",
    details: "Service visit for the rooftop units and split systems: belts, coils, refrigerant, drains.",
    where: ["clubhouse", "mechanical"],
    priority: "normal",
    vendor: true,
  },
  {
    key: "water-heaters",
    group: "half",
    title: "Flush the water heaters and boiler",
    details: "Drain sediment, test the relief valve, check the temperature setting.",
    where: ["mechanical", "clubhouse"],
    priority: "normal",
  },
  {
    key: "walkin",
    group: "half",
    title: "Walk-in cooler and freezer: gaskets, closers, heaters",
    details: "Gaskets seal all round, doors close on their own, frame heaters and drain lines work.",
    where: ["kitchen"],
    priority: "normal",
  },
  {
    key: "dish-machine",
    group: "half",
    title: "Dish machine: delime and service",
    details: "Delime, check wash and rinse temperatures and the chemical pumps.",
    where: ["kitchen"],
    priority: "normal",
    vendor: true,
  },
  // ---- every year
  {
    key: "extinguisher-cert",
    group: "year",
    title: "Fire extinguishers: annual inspection",
    details: "By a licensed company; every extinguisher gets a new tag.",
    where: ["clubhouse"],
    priority: "high",
    vendor: true,
  },
  {
    key: "fire-systems",
    group: "year",
    title: "Fire alarm, sprinklers and kitchen suppression",
    details: "Annual inspection and test of the alarm panel, sprinklers and the hood's suppression system.",
    where: ["clubhouse", "kitchen"],
    priority: "high",
    vendor: true,
  },
  {
    key: "backflow",
    group: "year",
    title: "Backflow devices: test and certify",
    details: "On the schedule the water district sets; send them the report.",
    where: ["mechanical", "course", "clubhouse"],
    priority: "normal",
    vendor: true,
  },
  {
    key: "emergency-full",
    group: "year",
    title: "Emergency lights: full-length test",
    details: "Run every emergency light on battery for the full 90 minutes.",
    where: ["clubhouse"],
    priority: "normal",
  },
  {
    key: "roof-decks",
    group: "year",
    title: "Roof, decks and railings",
    details: "Walk the roof for damage and ponding; check decks, stairs and railings are solid.",
    where: ["clubhouse", "building"],
    priority: "normal",
  },
  {
    key: "contracts",
    group: "year",
    title: "Review warranties and service contracts",
    details: "What's expiring, what's worth renewing, and which equipment is due for replacement.",
    where: [],
    priority: "low",
  },
];

/** The club's area this task most likely happens in, by its words; null if none matches. */
export function suggestArea(task: Pick<ChecklistTask, "where">, areas: readonly Pick<Area, "id" | "name">[]): string | null {
  for (const w of task.where) {
    const hit = areas.find((a) => a.name.toLowerCase().includes(w));
    if (hit) return hit.id;
  }
  return null;
}

/** Next Monday on or after d (the checklist starts on a Monday by default). */
export function nextMonday(d: string): string {
  return addDays(d, (8 - weekdayOf(d)) % 7);
}

/**
 * The first date for each ticked task, spread so a whole group doesn't land
 * on one day: weekly tasks across Monday to Friday, the rest two working days
 * apart (skipping weekends) from the start date.
 */
export function spreadStart(group: Group, index: number, base: string): string {
  if (group === "week") return addDays(nextMonday(base), index % 5);
  let d = base;
  for (let i = 0; i < index * 2; ) {
    d = addDays(d, 1);
    const wd = weekdayOf(d);
    if (wd !== 0 && wd !== 6) i++;
  }
  while (weekdayOf(d) === 0 || weekdayOf(d) === 6) d = addDays(d, 1);
  return d;
}

export interface ChecklistSchedule {
  key: string;
  title: string;
  details: string;
  priority: Priority;
  rule: RepeatRule;
  startOn: string;
  nextDueOn: string;
}

/** The recurring jobs to create for these tasks, from a start date, in checklist order. Unknown keys are ignored. */
export function checklistSchedules(keys: readonly string[], base: string, today: string): ChecklistSchedule[] {
  const chosen = new Set(keys);
  const out: ChecklistSchedule[] = [];
  for (const g of GROUPS) {
    const tasks = CHECKLIST.filter((t) => t.group === g.key && chosen.has(t.key));
    tasks.forEach((t, i) => {
      const startOn = spreadStart(g.key, i, base);
      const rule = GROUP_RULE[g.key];
      const first = nextOccurrence(rule, startOn, addDays(startOn, -1))!;
      const nextDueOn = first >= today ? first : nextOccurrence(rule, startOn, addDays(today, -1))!;
      out.push({
        key: t.key,
        title: t.title,
        details: t.vendor ? `${t.details} Usually done by an outside company: link the vendor on the job.` : t.details,
        priority: t.priority,
        rule,
        startOn,
        nextDueOn,
      });
    });
  }
  return out;
}
