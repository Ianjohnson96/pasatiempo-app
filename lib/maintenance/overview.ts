// The admin's home: what needs a look (trouble spots), what each tech is on,
// and equipment that keeps breaking. Admins (Ian, Steve) don't work jobs;
// they want to see where things are stuck without opening every one. Pure
// and tested (overview.test.ts).

import { isActive, isOverdue } from "./rules";
import { clubDay } from "./track";
import type { MxPerson, WorkOrder } from "./types";

export type TroubleKind = "urgent" | "late" | "overdue-wait" | "unseen" | "stale";

export interface Trouble {
  wo: WorkOrder;
  kind: TroubleKind;
  /** Why it's here, in a few words: "Urgent, not started", "Waiting past Dec 9". */
  why: string;
}

const HOUR = 3600000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const md = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

/**
 * Open jobs that need someone to look, most serious first, each once under
 * its most serious reason: urgent and not started; past its needed-by date;
 * waiting past the date it was expected back; reported a day ago and not yet
 * opened by the team; being worked on with no change for a week.
 */
export function troubleSpots(jobs: readonly WorkOrder[], today: string, now: number): Trouble[] {
  const out: Trouble[] = [];
  const seen = new Set<string>();
  const add = (wo: WorkOrder, kind: TroubleKind, why: string) => {
    if (seen.has(wo.id)) return;
    seen.add(wo.id);
    out.push({ wo, kind, why });
  };
  const open = jobs.filter((w) => isActive(w.status)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const w of open) if (w.priority === "urgent" && w.status === "open") add(w, "urgent", "Urgent, not started");
  for (const w of open) if (w.dueOn && isOverdue(w, today)) add(w, "late", `Was needed ${md(w.dueOn)}`);
  for (const w of open) if (w.status === "on_hold" && w.expectedOn && w.expectedOn < today) add(w, "overdue-wait", `Waiting past ${md(w.expectedOn)}`);
  for (const w of open)
    if (w.status === "open" && !w.seenAt && !w.scheduleId && now - Date.parse(w.createdAt) > 24 * HOUR) add(w, "unseen", "Not opened by the team in a day");
  for (const w of open)
    if (w.status === "in_progress" && now - Date.parse(w.updatedAt) > 7 * 24 * HOUR) add(w, "stale", `No update since ${md(clubDay(w.updatedAt))}`);
  return out;
}

/** Equipment with this many reported jobs or more in 30 days: worth a repair-or-replace look. */
export const REPEAT_JOBS = 3;

export function repeatEquipment(jobs: readonly WorkOrder[], today: string): { id: string; name: string; count: number }[] {
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 30 * 24 * HOUR).toISOString().slice(0, 10);
  const m = new Map<string, { id: string; name: string; count: number }>();
  for (const w of jobs) {
    if (!w.itemId || w.status === "cancelled" || w.scheduleId || clubDay(w.createdAt) < since) continue;
    const r = m.get(w.itemId) ?? { id: w.itemId, name: w.itemName ?? "Equipment", count: 0 };
    r.count++;
    m.set(w.itemId, r);
  }
  return [...m.values()].filter((r) => r.count >= REPEAT_JOBS).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export interface TechNow {
  person: MxPerson;
  /** The job they're on, if any (the most recently started). */
  on: WorkOrder | null;
  /** Other jobs they've started and not finished. */
  alsoOn: number;
  /** Jobs they're waiting on (parts, vendor). */
  waiting: number;
  /** Fixed by them today. */
  fixedToday: number;
}

/** Each tech: what they're on now, what they're waiting on, what they fixed today. */
export function teamNow(jobs: readonly WorkOrder[], people: readonly MxPerson[], today: string): TechNow[] {
  return people
    .filter((p) => p.role === "tech")
    .map((person) => {
      const mine = jobs.filter((w) => w.assignee === person.email);
      const working = mine.filter((w) => w.status === "in_progress").sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? ""));
      return {
        person,
        on: working[0] ?? null,
        alsoOn: Math.max(0, working.length - 1),
        waiting: mine.filter((w) => w.status === "on_hold").length,
        fixedToday: mine.filter((w) => w.status === "done" && w.doneAt && clubDay(w.doneAt) === today).length,
      };
    });
}
