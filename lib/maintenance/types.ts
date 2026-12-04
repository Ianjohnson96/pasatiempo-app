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

export const STATUS_LABEL: Record<Status, string> = {
  open: "Open",
  in_progress: "In progress",
  on_hold: "On hold",
  done: "Done",
  cancelled: "Cancelled",
};

/** Still somebody's problem. */
export const ACTIVE_STATUSES: readonly Status[] = ["open", "in_progress", "on_hold"];

export const HOLD_REASONS = ["Waiting on parts", "Waiting on a vendor", "Can't get access", "Other"] as const;

export const DEPARTMENTS = ["outside", "shop", "clubhouse"] as const;
export type Department = (typeof DEPARTMENTS)[number];

export const DEPARTMENT_LABEL: Record<Department, string> = {
  outside: "Outside services",
  shop: "Golf shop",
  clubhouse: "Clubhouse & F&B",
};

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
  department: Department;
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
  priority: Priority;
  status: Status;
  holdReason: string | null;
  assignee: string | null;
  reportedBy: string;
  dueOn: string | null;
  scheduleId: string | null;
  scheduledFor: string | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  doneAt: string | null;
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

/** Someone who can use the app, for assignment pickers and names. */
export interface MxPerson {
  email: string;
  name: string;
  role: MxRole;
}

export type ActionResult<T = void> = { ok: true; value: T } | { ok: false; error: string };
