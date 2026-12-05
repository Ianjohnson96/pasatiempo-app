import { isOverdue } from "./rules";
import { addDays, createsOn, projected } from "./schedule";
import { shortDate } from "./track";
import type { Schedule, WorkOrder } from "./types";

// The Planner's data: what's due on which day. Real jobs with a due date, and
// the dates recurring jobs will land on that haven't made their job yet.
// Pure, so it's tested (planner.test.ts); the Planner page only draws it.

export type PlanKind = "late" | "job" | "planned" | "done";

export interface PlanEvent {
  key: string;
  date: string;
  title: string;
  kind: PlanKind;
  href: string;
  area: string | null;
  /** Who it's for (a tech's email), or null for whoever's free. */
  who: string | null;
  /** Made by, or coming from, a recurring job. */
  recurring: boolean;
  scheduleId: string | null;
  /** A planned date that is the recurring job's very next one: it can be made now or skipped. */
  next: boolean;
  /** A planned date with lead time: the day its job will appear on the board. */
  appearsOn: string | null;
  urgent: boolean;
}

const KIND_ORDER: Record<PlanKind, number> = { late: 0, job: 1, planned: 2, done: 3 };

function byDayThenKind(a: PlanEvent, b: PlanEvent): number {
  return a.date.localeCompare(b.date) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.title.localeCompare(b.title);
}

function fromJob(w: WorkOrder, today: string): PlanEvent {
  return {
    key: w.id,
    date: w.dueOn!,
    title: w.title,
    kind: w.status === "done" ? "done" : isOverdue(w, today) ? "late" : "job",
    href: `/admin/fix-me/wo/${w.number}`,
    area: w.areaName,
    who: w.assignee,
    recurring: !!w.scheduleId,
    scheduleId: w.scheduleId,
    next: false,
    appearsOn: null,
    urgent: w.priority === "urgent" && w.status !== "done",
  };
}

/** Everything due from `from` to `to` inclusive, in day order. */
export function planEvents(jobs: readonly WorkOrder[], schedules: readonly Schedule[], from: string, to: string, today: string): PlanEvent[] {
  const out: PlanEvent[] = [];
  const made = new Set(jobs.filter((w) => w.scheduleId && w.scheduledFor).map((w) => `${w.scheduleId}:${w.scheduledFor}`));
  for (const w of jobs) {
    if (!w.dueOn || w.dueOn < from || w.dueOn > to || w.status === "cancelled") continue;
    out.push(fromJob(w, today));
  }
  for (const s of schedules) {
    const clock = { rule: s.rule, startOn: s.startOn, nextDueOn: s.nextDueOn, leadDays: s.leadDays, active: s.active };
    for (const d of projected(clock, from < today ? today : from, to)) {
      if (made.has(`${s.id}:${d}`)) continue;
      const appears = s.leadDays ? createsOn(d, s.leadDays) : null;
      out.push({
        key: `${s.id}:${d}`,
        date: d,
        title: s.title,
        kind: "planned",
        href: `/admin/fix-me/recurring/${s.id}`,
        area: s.itemName ?? s.areaName,
        who: s.assignee,
        recurring: true,
        scheduleId: s.id,
        next: d === s.nextDueOn,
        appearsOn: appears && appears > today ? appears : null,
        urgent: false,
      });
    }
  }
  return out.sort(byDayThenKind);
}

/** Open jobs whose due date has passed, oldest first: the top of "Coming up". */
export function overdueJobs(jobs: readonly WorkOrder[], today: string): PlanEvent[] {
  return jobs
    .filter((w) => isOverdue(w, today))
    .map((w) => fromJob(w, today))
    .sort(byDayThenKind);
}

/** The next `days` days from today, finished jobs left out (they're history, not plans). */
export function comingUp(jobs: readonly WorkOrder[], schedules: readonly Schedule[], today: string, days = 14): PlanEvent[] {
  return planEvents(jobs, schedules, today, addDays(today, days - 1), today).filter((e) => e.kind !== "done");
}

/** Events grouped by day, keeping their order. */
export function byDay(events: readonly PlanEvent[]): [string, PlanEvent[]][] {
  const m = new Map<string, PlanEvent[]>();
  for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e]);
  return [...m];
}

/** "Today", "Tomorrow", or "Mon, Dec 7". */
export function dayLabel(d: string, today: string): string {
  if (d === today) return "Today";
  if (d === addDays(today, 1)) return "Tomorrow";
  return shortDate(d);
}
