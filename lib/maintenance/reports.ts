// The Reports page's numbers: how much was reported and fixed over a period,
// how long things take, and where the work comes from (areas, equipment,
// vendors, urgency, who fixed it). Pure and tested (reports.test.ts); the
// page fetches the jobs (data.ts listReportJobs) and draws the result.
//
// Times are medians ("typical"), not averages: one cart that waited a month
// for a part shouldn't make every job look slow. Cancelled jobs count
// nowhere. Days are club days (Pacific), weeks run Monday to Sunday as on
// the staff schedule.

import { addDays, daysBetween, weekdayOf } from "./schedule";
import { clubDay } from "./track";
import { ACTIVE_STATUSES, PRIORITIES, type Priority, type WorkOrder } from "./types";

export const PERIODS = [
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "year", label: "This year" },
] as const;
export type Period = (typeof PERIODS)[number]["key"];

export function isPeriod(v: string | undefined | null): v is Period {
  return PERIODS.some((p) => p.key === v);
}

export interface Range {
  /** First club day in the period. */
  from: string;
  /** Last club day (today). */
  to: string;
  /** "In the last 30 days", "So far this year". */
  phrase: string;
  /** How the chart buckets it. */
  bucket: "day" | "week" | "month";
}

export function periodRange(p: Period, today: string): Range {
  switch (p) {
    case "7d":
      return { from: addDays(today, -6), to: today, phrase: "In the last 7 days", bucket: "day" };
    case "30d":
      return { from: addDays(today, -29), to: today, phrase: "In the last 30 days", bucket: "week" };
    case "90d":
      return { from: addDays(today, -89), to: today, phrase: "In the last 90 days", bucket: "week" };
    case "year":
      return { from: `${today.slice(0, 4)}-01-01`, to: today, phrase: "So far this year", bucket: "month" };
  }
}

export interface Bucket {
  /** First day of the bucket. */
  start: string;
  /** "Mon 1", "Dec 1", "Dec". */
  label: string;
  /** "Week of Dec 1": for the tooltip and the table. */
  long: string;
  reported: number;
  fixed: number;
}

export interface Row {
  key: string;
  name: string;
  reported: number;
  fixed: number;
  open: number;
  /** Typical hours from report to fixed, for jobs fixed in the period. */
  fixHours: number | null;
}

export interface Report {
  range: Range;
  /** Reported by people in the period (recurring jobs counted apart). */
  reported: number;
  /** Made by recurring schedules in the period. */
  recurring: number;
  fixed: number;
  openNow: number;
  lateNow: number;
  /** Typical hours from report (or creation) to fixed. */
  fixHours: number | null;
  /** Typical hours from report to someone starting it. */
  startHours: number | null;
  /** Of jobs fixed in the period that had a needed-by date, the share fixed by it (0–100). */
  onTimePct: number | null;
  /** How many fixed jobs had a needed-by date (what onTimePct is out of). */
  onTimeOf: number;
  buckets: Bucket[];
  byArea: Row[];
  byItem: Row[];
  byVendor: Row[];
  byPriority: (Row & { priority: Priority })[];
  /** Fixed in the period, by who was on the job. */
  byTech: { email: string; fixed: number }[];
  /** Open jobs, oldest first. */
  oldestOpen: WorkOrder[];
}

const HOUR = 3600000;

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function hoursBetween(a: string, b: string): number {
  return Math.max(0, (Date.parse(b) - Date.parse(a)) / HOUR);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const md = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

function bucketStart(d: string, b: Range["bucket"]): string {
  if (b === "day") return d;
  if (b === "month") return `${d.slice(0, 7)}-01`;
  return addDays(d, -((weekdayOf(d) + 6) % 7));
}

/** Every bucket in the range, in order, empty. The first week or month may start before the range. */
export function emptyBuckets(r: Range): Bucket[] {
  const out: Bucket[] = [];
  let d = bucketStart(r.from, r.bucket);
  while (d <= r.to) {
    if (r.bucket === "day") out.push({ start: d, label: `${DAYS[weekdayOf(d)]} ${Number(d.slice(8))}`, long: md(d), reported: 0, fixed: 0 });
    else if (r.bucket === "week") out.push({ start: d, label: md(d), long: `Week of ${md(d)}`, reported: 0, fixed: 0 });
    else out.push({ start: d, label: MONTHS[Number(d.slice(5, 7)) - 1], long: `${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`, reported: 0, fixed: 0 });
    if (r.bucket === "day") d = addDays(d, 1);
    else if (r.bucket === "week") d = addDays(d, 7);
    else {
      const [y, m] = d.split("-").map(Number);
      d = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
    }
  }
  return out;
}

const isActive = (w: WorkOrder) => ACTIVE_STATUSES.includes(w.status);

export function buildReport(jobs: readonly WorkOrder[], range: Range, today: string): Report {
  const live = jobs.filter((w) => w.status !== "cancelled");
  const inRange = (iso: string | null) => {
    if (!iso) return false;
    const d = clubDay(iso);
    return d >= range.from && d <= range.to;
  };
  const created = live.filter((w) => inRange(w.createdAt));
  const reportedJobs = created.filter((w) => !w.scheduleId);
  const fixedJobs = live.filter((w) => w.status === "done" && inRange(w.doneAt));
  const open = live.filter(isActive);
  const fixTime = (w: WorkOrder) => hoursBetween(w.createdAt, w.doneAt!);

  const withDue = fixedJobs.filter((w) => w.dueOn);
  const onTime = withDue.filter((w) => clubDay(w.doneAt!) <= w.dueOn!).length;

  const buckets = emptyBuckets(range);
  const slot = (iso: string) => {
    const k = bucketStart(clubDay(iso), range.bucket);
    return buckets.find((b) => b.start === k);
  };
  for (const w of reportedJobs) {
    const b = slot(w.createdAt);
    if (b) b.reported++;
  }
  for (const w of fixedJobs) {
    const b = slot(w.doneAt!);
    if (b) b.fixed++;
  }

  // One table per way of slicing the work. Rows with nothing in the period and nothing open are left out.
  function slice(keyOf: (w: WorkOrder) => [string, string] | null): Row[] {
    const m = new Map<string, Row & { times: number[] }>();
    const row = (w: WorkOrder) => {
      const k = keyOf(w);
      if (!k) return null;
      if (!m.has(k[0])) m.set(k[0], { key: k[0], name: k[1], reported: 0, fixed: 0, open: 0, fixHours: null, times: [] });
      return m.get(k[0])!;
    };
    for (const w of created) {
      const r = row(w);
      if (r) r.reported++;
    }
    for (const w of fixedJobs) {
      const r = row(w);
      if (r) {
        r.fixed++;
        r.times.push(fixTime(w));
      }
    }
    for (const w of open) {
      const r = row(w);
      if (r) r.open++;
    }
    return [...m.values()]
      .map(({ times, ...r }) => ({ ...r, fixHours: median(times) }))
      .sort((a, b) => b.reported - a.reported || b.open - a.open || a.name.localeCompare(b.name));
  }

  const byPriority = PRIORITIES.map((p) => {
    const r = slice((w) => (w.priority === p ? [p, p] : null))[0];
    return { ...(r ?? { key: p, name: p, reported: 0, fixed: 0, open: 0, fixHours: null }), priority: p };
  });

  const tech = new Map<string, number>();
  for (const w of fixedJobs) if (w.assignee) tech.set(w.assignee, (tech.get(w.assignee) ?? 0) + 1);

  return {
    range,
    reported: reportedJobs.length,
    recurring: created.length - reportedJobs.length,
    fixed: fixedJobs.length,
    openNow: open.length,
    lateNow: open.filter((w) => w.dueOn && w.dueOn < today).length,
    fixHours: median(fixedJobs.map(fixTime)),
    startHours: median(live.filter((w) => w.startedAt && inRange(w.startedAt) && !w.scheduleId).map((w) => hoursBetween(w.createdAt, w.startedAt!))),
    onTimePct: withDue.length ? Math.round((onTime / withDue.length) * 100) : null,
    onTimeOf: withDue.length,
    buckets,
    byArea: slice((w) => [w.areaId ?? "none", w.areaName ?? "No area given"]),
    byItem: slice((w) => (w.itemId ? [w.itemId, w.itemName ?? "Equipment"] : null))
      .filter((r) => r.reported > 0)
      .slice(0, 8),
    byVendor: slice((w) => (w.vendorId ? [w.vendorId, w.vendorName ?? "Vendor"] : null)),
    byPriority,
    byTech: [...tech.entries()].map(([email, fixed]) => ({ email, fixed })).sort((a, b) => b.fixed - a.fixed),
    oldestOpen: [...open].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, 5),
  };
}

/** "Under an hour", "5 hours", "2 days", "3 weeks". */
export function duration(hours: number | null): string {
  if (hours == null) return "—";
  if (hours < 1) return "Under an hour";
  if (hours < 36) return `${Math.round(hours)} ${Math.round(hours) === 1 ? "hour" : "hours"}`;
  const days = hours / 24;
  if (days < 14) return `${Math.round(days)} days`;
  return `${Math.round(days / 7)} weeks`;
}

/** Days a job has been open, for "Waiting longest". */
export function daysOpen(w: Pick<WorkOrder, "createdAt">, today: string): number {
  return daysBetween(clubDay(w.createdAt), today);
}

// ---------------------------------------------------------------------------
// The jobs as a spreadsheet (Reports → Download)
// ---------------------------------------------------------------------------

const CSV_HEAD = [
  "Job",
  "What",
  "Area",
  "Spot",
  "Equipment",
  "Vendor",
  "Urgency",
  "Status",
  "Reported by",
  "Reported",
  "Started",
  "Fixed",
  "Hours to fix",
  "Needed by",
  "Recurring",
];

function cell(v: string | number | null | undefined): string {
  const s = v == null ? "" : String(v);
  // Quote anything with a comma, quote or line break; defuse a leading =, +, - or @ so a spreadsheet never runs it as a formula.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The period's jobs (reported, fixed or still open in it), one row each, oldest first. */
export function reportCsv(jobs: readonly WorkOrder[], range: Range, nameOf: (email: string | null) => string): string {
  const day = (iso: string | null) => (iso ? clubDay(iso) : "");
  const rows = jobs
    .filter((w) => {
      const c = clubDay(w.createdAt);
      const d = w.doneAt ? clubDay(w.doneAt) : null;
      return (c >= range.from && c <= range.to) || (d != null && d >= range.from && d <= range.to) || isActive(w);
    })
    .sort((a, b) => a.number - b.number)
    .map((w) =>
      [
        w.number,
        w.title,
        w.areaName,
        w.spot,
        w.itemName,
        w.vendorName,
        w.priority,
        w.status === "on_hold" ? "waiting" : w.status.replace("_", " "),
        w.reportedBy === "scheduled" ? "Recurring" : nameOf(w.reportedBy),
        day(w.createdAt),
        day(w.startedAt),
        day(w.doneAt),
        w.doneAt ? Math.round(hoursBetween(w.createdAt, w.doneAt) * 10) / 10 : null,
        w.dueOn,
        w.scheduleId ? "yes" : "",
      ]
        .map(cell)
        .join(","),
    );
  return [CSV_HEAD.join(","), ...rows].join("\r\n") + "\r\n";
}
