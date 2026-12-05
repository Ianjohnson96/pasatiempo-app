import { placeText } from "./queue";
import { nameOf } from "./rules";
import type { MxPerson, WorkOrder } from "./types";

// Where a job stands, as the four steps on the job page. Pure, so it's tested.

/** "Thu Dec 4" — short club dates. */
export function shortDate(d: string): string {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** "Dec 4, 8:40 AM" in club time. */
export function stamp(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });
}

/** The club's calendar day (YYYY-MM-DD) for a timestamp. */
export function clubDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

/** For the track: just the time if it was today, else the date. */
export function brief(iso: string, today: string): string {
  if (clubDay(iso) === today) return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" });
}

export type Step = {
  key: string;
  label: string;
  /** Who, or what it's waiting on. */
  detail: string | null;
  /** When: a time today, else a date. */
  at: string | null;
  state: "done" | "now" | "todo";
  tone?: "waiting" | "urgent";
};

/**
 * The four steps every job goes through, the way a reporter thinks about it:
 * did they get it, has anyone looked, is someone on it, is it fixed. Waiting
 * takes the third step's place, in slate, with what it's waiting on.
 */
export function trackSteps(wo: WorkOrder, people: MxPerson[], me: string, today: string): Step[] {
  const at = (iso: string | null) => (iso ? brief(iso, today) : null);
  const who = (email: string | null) => (email && email === me ? "You" : nameOf(email, people).split(" ")[0]);
  const scheduled = wo.reportedBy === "scheduled";
  const done = wo.status === "done";
  const started = wo.status === "in_progress" || wo.status === "on_hold" || done;
  const seen = !!wo.seenAt || started;
  const reported: Step = {
    key: "reported",
    label: scheduled ? "Scheduled" : "Reported",
    detail: scheduled ? "Recurring" : who(wo.reportedBy),
    at: at(wo.createdAt),
    state: "done",
  };
  const seenStep: Step = {
    key: "seen",
    label: "Seen",
    detail: wo.seenAt ? who(wo.seenBy) : seen ? null : "Not yet",
    at: at(wo.seenAt),
    state: seen ? "done" : "now",
  };
  let work: Step;
  if (wo.status === "on_hold") {
    const reason = (wo.holdReason ?? "Waiting").replace(/:.*/, "");
    work = { key: "work", label: "Waiting", detail: reason, at: wo.expectedOn ? `Expected ${shortDate(wo.expectedOn).replace(/^\w+, /, "")}` : null, state: "now", tone: "waiting" };
  } else {
    work = {
      key: "work",
      label: "Working on it",
      detail: started && wo.assignee ? who(wo.assignee) : !started && wo.queuePlace ? placeText(wo.queuePlace) : null,
      at: started ? at(wo.startedAt) : !started && wo.queuePlace && wo.assignee ? `for ${who(wo.assignee)}` : null,
      state: done ? "done" : started ? "now" : "todo",
    };
  }
  const fixed: Step = { key: "done", label: "Fixed", detail: null, at: done ? at(wo.doneAt) : null, state: done ? "done" : "todo" };
  if (!seen) seenStep.tone = wo.priority === "urgent" ? "urgent" : undefined;
  return [reported, seenStep, work, fixed];
}

