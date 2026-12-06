// Fix Me (internal name: maintenance): shapes shared by the server and the screens. Only type imports, so
// client components can use the labels too.
//
// Spec: docs/superpowers/specs/2026-12-04-maintenance-work-orders-design.md

import type { RepeatRule } from "./schedule";

export const PRIORITIES = ["urgent", "high", "normal", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_LABEL: Record<Priority, string> = {
  urgent: "Urgent",
  high: "High",
  normal: "Normal",
  low: "Low",
};

/** What each level means, shown under the choice on the report form. */
export const PRIORITY_HINT: Record<Priority, string> = {
  urgent: "Safety risk, or members affected right now",
  high: "Needs fixing today or tomorrow",
  normal: "This week",
  low: "When there's time",
};

export const STATUSES = ["open", "in_progress", "on_hold", "done", "cancelled"] as const;
export type Status = (typeof STATUSES)[number];

// Stored values stay as they were; the labels are what Patrick's team and the
// reporters see (round 2: docs/superpowers/specs/2026-12-04-fix-me-round-2.md).
export const STATUS_LABEL: Record<Status, string> = {
  open: "New",
  in_progress: "Working on it",
  on_hold: "Waiting",
  done: "Done",
  cancelled: "Cancelled",
};

/** Still somebody's problem. */
export const ACTIVE_STATUSES: readonly Status[] = ["open", "in_progress", "on_hold"];

/** Why a job is waiting. The reporter sees the reason, the detail and the expected date. */
export const HOLD_REASONS = ["Getting parts", "Waiting on a vendor", "Delayed", "Scheduled", "Other"] as const;

/**
 * A group of areas ("Hollins House", "Golf shop"). Kept in the app
 * (maintenance.departments, Settings → Areas); `key` is what areas store.
 */
export type Department = string;

export interface AreaGroup {
  key: Department;
  label: string;
  sort: number;
}

export const CATEGORIES = ["cart", "kitchen", "pos_it", "building", "equipment", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  cart: "Carts",
  kitchen: "Kitchen",
  pos_it: "POS & IT",
  building: "Building",
  equipment: "Equipment",
  other: "Other",
};

export type MxRole = "admin" | "tech" | "reporter";

export interface Area {
  id: string;
  name: string;
  /** The group's key. */
  department: Department;
  /** The group's name and place, so pickers can head their lists. */
  group: string;
  groupSort: number;
  sort: number;
  active: boolean;
}

export interface Item {
  id: string;
  name: string;
  areaId: string | null;
  areaName: string | null;
  category: Category;
  tag: string | null;
  make: string | null;
  model: string | null;
  serial: string | null;
  purchasedOn: string | null;
  warrantyEndsOn: string | null;
  warrantyNotes: string | null;
  /** The vendor in the directory who services it (round 4). */
  vendorId: string | null;
  /** The vendor's name, phone and email: from the directory, else the old typed-in fields. */
  vendorName: string | null;
  vendorPhone: string | null;
  vendorEmail: string | null;
  notes: string | null;
  active: boolean;
  /** Work orders still open against it (filled by list queries). */
  openCount?: number;
}

export interface WorkOrder {
  id: string;
  number: number;
  title: string;
  details: string | null;
  areaId: string | null;
  areaName: string | null;
  department: Department | null;
  spot: string | null;
  itemId: string | null;
  itemName: string | null;
  /** The vendor called out for this job, if any (round 4). */
  vendorId: string | null;
  vendorName: string | null;
  priority: Priority;
  status: Status;
  holdReason: string | null;
  /** While waiting: when the team expects to get back to it. */
  expectedOn: string | null;
  /** Who is on it: set automatically by whoever taps Start (no assigning). */
  assignee: string | null;
  reportedBy: string;
  /** Needed by: the reporter's date, else the urgency's usual target. */
  dueOn: string | null;
  /** The reporter's "best time to get in". */
  timingNote: string | null;
  /** When the maintenance team first opened it. */
  seenAt: string | null;
  seenBy: string | null;
  scheduleId: string | null;
  scheduledFor: string | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  doneAt: string | null;
  /** Stored position in the team's queue; null when not in line. */
  queuePos: number | null;
  /** Place in line from 1 (worked out from queuePos), for everyone to see. */
  queuePlace?: number | null;
  /** First photo's signed URL, for the list thumbnail. */
  thumb?: string | null;
  photoCount?: number;
}

export type EventKind = "created" | "comment" | "status" | "assign" | "priority" | "edit";

export interface WoEvent {
  id: string;
  kind: EventKind;
  actor: string | null;
  body: string | null;
  fromValue: string | null;
  toValue: string | null;
  createdAt: string;
  photos: Photo[];
}

export interface Photo {
  id: string;
  path: string;
  url: string | null;
  eventId: string | null;
  width: number | null;
  height: number | null;
  createdAt: string;
}

export interface Schedule {
  id: string;
  title: string;
  details: string | null;
  areaId: string | null;
  areaName: string | null;
  itemId: string | null;
  itemName: string | null;
  priority: Priority;
  assignee: string | null;
  rule: RepeatRule;
  startOn: string;
  leadDays: number;
  /** Null while a from-completion job waits to be done. */
  nextDueOn: string | null;
  lastCreatedOn: string | null;
  active: boolean;
}

/** A contractor the club calls (round 4: supabase/migration-maintenance-4.sql). */
export interface Vendor {
  id: string;
  name: string;
  /** What they do: "HVAC", "Kitchen equipment". */
  trade: string | null;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  /** The club's account number with them. */
  accountNo: string | null;
  notes: string | null;
  active: boolean;
  /** Equipment they service (filled by list queries). */
  itemCount?: number;
  /** Jobs with them still open (filled by list queries). */
  openCount?: number;
}

/** Someone who can use the app, for assignment pickers and names. */
export interface MxPerson {
  email: string;
  name: string;
  role: MxRole;
}

export type ActionResult<T = void> = { ok: true; value: T } | { ok: false; error: string };
