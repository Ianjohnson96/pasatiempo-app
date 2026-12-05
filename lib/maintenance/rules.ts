import { ACTIVE_STATUSES, type MxPerson, type MxRole, type Priority, type Status, type WorkOrder } from "./types";

// Who may do what, which status can follow which, and how lists sort. Pure, so
// the screens and the server actions agree, and it is all tested
// (rules.test.ts). Server actions call these again: a hidden button is not a
// permission.

export type Action =
  | "create"
  | "comment"
  | "follow"
  | "assign"
  | "status"
  | "priority"
  | "edit"
  | "cancel"
  | "queue"
  | "delete"
  | "items"
  | "plan"
  | "schedules";

/**
 * Can this person do this to this work order?
 *
 * Only the two techs (Patrick and his assistant) work jobs: open them (seen),
 * start them, mark them waiting or done, hand one to each other and order
 * the queue. Everyone else with a sign-in reports. Reporters see the whole
 * board (the cheapest duplicate check is seeing the ice machine is already on
 * it) and can edit their own report, including its urgency, until it's done.
 * Admins (Ian, Steve) run the app (settings, equipment, the planner,
 * deleting), edit any job and hand jobs to Patrick or his assistant, but
 * don't work jobs themselves, so are never on one (actions.ts checks the
 * person handed a job is a tech).
 *
 * "plan" is the planner: recurring jobs (add, change, skip one, make one
 * now, pause, delete). Patrick sets most of those up, so the techs plan as
 * well as admins. "schedules" covers the app's settings and areas: admins.
 */
export function can(role: MxRole | null, action: Action, me: string, wo?: Pick<WorkOrder, "reportedBy" | "status"> | null): boolean {
  if (!role) return false;
  const own = !!wo && wo.reportedBy === me;
  if (role === "admin") return action !== "status" && action !== "queue";
  switch (action) {
    case "create":
    case "comment":
    case "follow":
      return true;
    case "status":
    case "assign":
    case "queue":
    case "items":
    case "plan":
      return role === "tech";
    case "edit":
    case "priority":
      if (role === "tech") return true;
      return own && isActive(wo!.status);
    case "cancel":
      if (role === "tech") return true;
      return own && wo!.status === "open";
    case "delete":
    case "schedules":
      return false;
  }
}

/** The cookie an admin's "See Fix Me as" choice is kept in. */
export const VIEW_COOKIE = "fx-view";

/**
 * The role Fix Me treats this person as. An admin can choose to see (and
 * use) Fix Me as a tech or a reporter, to check how it works for them
 * (Ian, Dec 5); anyone else's choice is ignored, so it can only step down.
 */
export function viewRole(real: MxRole, chosen: string | undefined): MxRole {
  return real === "admin" && (chosen === "tech" || chosen === "reporter") ? chosen : real;
}

const NEXT: Record<Status, readonly Status[]> = {
  open: ["in_progress", "on_hold", "done", "cancelled"],
  in_progress: ["on_hold", "done", "open", "cancelled"],
  on_hold: ["in_progress", "done", "open", "cancelled"],
  done: ["open"],
  cancelled: ["open"],
};

export function canMove(from: Status, to: Status): boolean {
  return NEXT[from].includes(to);
}

export function nextStatuses(from: Status): readonly Status[] {
  return NEXT[from];
}

/** The one button a tech most likely wants next. */
export function primaryStep(status: Status): { to: Status; label: string } {
  switch (status) {
    case "open":
      return { to: "in_progress", label: "Start" };
    case "in_progress":
      return { to: "done", label: "Mark done" };
    case "on_hold":
      return { to: "in_progress", label: "Back to work" };
    case "done":
    case "cancelled":
      return { to: "open", label: "Reopen" };
  }
}

export function isActive(status: Status): boolean {
  return ACTIVE_STATUSES.includes(status);
}

export function isOverdue(wo: Pick<WorkOrder, "status" | "dueOn">, today: string): boolean {
  return isActive(wo.status) && !!wo.dueOn && wo.dueOn < today;
}

export const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

/**
 * List order: urgent jobs on top. Within active work: priority,
 * then overdue, then soonest due, then oldest first (the thing that has waited
 * longest). Closed work after, most recently closed first.
 */
export function compareWorkOrders(today: string) {
  return (a: WorkOrder, b: WorkOrder): number => {
    const aa = isActive(a.status);
    const ba = isActive(b.status);
    if (aa !== ba) return aa ? -1 : 1;
    if (!aa) return (b.doneAt ?? b.updatedAt).localeCompare(a.doneAt ?? a.updatedAt);
    const p = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (p) return p;
    const ao = isOverdue(a, today);
    const bo = isOverdue(b, today);
    if (ao !== bo) return ao ? -1 : 1;
    if (a.dueOn !== b.dueOn) {
      if (!a.dueOn) return 1;
      if (!b.dueOn) return -1;
      return a.dueOn.localeCompare(b.dueOn);
    }
    return a.createdAt.localeCompare(b.createdAt);
  };
}

export type ListFilter = "open" | "new" | "in_progress" | "mine" | "urgent" | "on_hold" | "done" | "all";

export const FILTER_LABEL: Record<ListFilter, string> = {
  open: "Open",
  new: "New",
  in_progress: "Working on it",
  mine: "Mine",
  urgent: "Urgent",
  on_hold: "Waiting",
  done: "Done",
  all: "All",
};

export function matchesFilter(wo: WorkOrder, filter: ListFilter, me: string): boolean {
  switch (filter) {
    case "open":
      return isActive(wo.status);
    case "new":
      return wo.status === "open";
    case "in_progress":
      return wo.status === "in_progress";
    case "mine":
      return isActive(wo.status) && (wo.assignee === me || (!wo.assignee && wo.reportedBy === me));
    case "urgent":
      return isActive(wo.status) && wo.priority === "urgent";
    case "on_hold":
      return wo.status === "on_hold";
    case "done":
      return wo.status === "done" || wo.status === "cancelled";
    case "all":
      return true;
  }
}

export function matchesSearch(wo: WorkOrder, q: string): boolean {
  const s = q.trim().toLowerCase().replace(/^#/, "");
  if (!s) return true;
  return [String(wo.number), wo.title, wo.details, wo.areaName, wo.itemName, wo.spot].some((v) => !!v && v.toLowerCase().includes(s));
}

/** "just now", "12m", "3h", "2d", "5w". */
export function age(iso: string, now: Date = new Date()): string {
  const mins = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 14) return `${d}d`;
  return `${Math.floor(d / 7)}w`;
}

/** A person's display name: their hub name, else the part of the email before @. */
export function nameOf(email: string | null | undefined, people: readonly MxPerson[]): string {
  if (!email) return "Nobody yet";
  const p = people.find((x) => x.email === email);
  if (p?.name) return p.name;
  const local = email.split("@")[0];
  return local.charAt(0).toUpperCase() + local.slice(1);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
