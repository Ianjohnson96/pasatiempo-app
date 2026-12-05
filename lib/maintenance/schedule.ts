// Recurring upkeep: the repeat rules ("every 2 weeks on Mon and Thu", "the
// last day of every month", "2nd Tuesday, April to October only") and when
// each schedule's next work order is due. Pure and tested (schedule.test.ts);
// the daily cron (lib/maintenance/run.ts) does the writing.
//
// Dates are plain "YYYY-MM-DD" club-calendar days. Arithmetic is done in UTC
// on purpose so a daylight-saving change can never move a due date.

export const FREQS = ["day", "week", "month", "year"] as const;
export type Freq = (typeof FREQS)[number];

export interface RepeatRule {
  freq: Freq;
  /** Every N days / weeks / months / years. */
  every: number;
  /** Weekly: which days (0 = Sunday … 6 = Saturday). Empty = the start date's weekday. */
  weekdays?: number[];
  /** Monthly and yearly: a date in the month, or "the 2nd Tuesday". */
  monthMode?: "day" | "nth";
  /** 1–31, or -1 for the last day of the month. Missing = the start date's day. */
  monthDay?: number;
  /** 1–4, or -1 for the last one. */
  nth?: number;
  /** 0–6, the weekday for "nth". */
  nthWeekday?: number;
  /** Yearly: the month, 1–12. Missing = the start date's month. */
  month?: number;
  /** Seasonal: only these months (1–12). Empty or missing = all year. */
  months?: number[];
  /** "calendar": stays on its dates. "completion": next one counts from when the last was done. */
  basis: "calendar" | "completion";
}

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Ready-made rules for the schedule form's quick picks. */
export const PRESETS: { label: string; rule: RepeatRule }[] = [
  { label: "Every day", rule: { freq: "day", every: 1, basis: "calendar" } },
  { label: "Every week", rule: { freq: "week", every: 1, basis: "calendar" } },
  { label: "Every 2 weeks", rule: { freq: "week", every: 2, basis: "calendar" } },
  { label: "Every month", rule: { freq: "month", every: 1, monthMode: "day", basis: "calendar" } },
  { label: "Every 3 months", rule: { freq: "month", every: 3, monthMode: "day", basis: "calendar" } },
  { label: "Every 6 months", rule: { freq: "month", every: 6, monthMode: "day", basis: "calendar" } },
  { label: "Every year", rule: { freq: "year", every: 1, monthMode: "day", basis: "calendar" } },
];

// ---------------------------------------------------------------------------
// Day arithmetic
// ---------------------------------------------------------------------------

function parse(d: string): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

function fmt(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: string, n: number): string {
  const x = parse(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fmt(x);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
}

export function weekdayOf(d: string): number {
  return parse(d).getUTCDay();
}

function lastDayOfMonth(y: number, m0: number): number {
  return new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
}

/** Monday of the week containing d (weeks run Monday–Sunday, as on the staff schedule). */
function weekStart(d: string): string {
  return addDays(d, -((weekdayOf(d) + 6) % 7));
}

function monthIndex(d: string): number {
  const x = parse(d);
  return x.getUTCFullYear() * 12 + x.getUTCMonth();
}

/** Is `d` the nth (or last, n = -1) such weekday of its month? */
function isNthWeekday(d: string, nth: number, weekday: number): boolean {
  const x = parse(d);
  if (x.getUTCDay() !== weekday) return false;
  const day = x.getUTCDate();
  if (nth === -1) return day + 7 > lastDayOfMonth(x.getUTCFullYear(), x.getUTCMonth());
  return Math.ceil(day / 7) === nth;
}

/** Does `d` match a "day of the month" (clamped: the 31st falls on the 30th in a 30-day month). */
function isMonthDay(d: string, monthDay: number): boolean {
  const x = parse(d);
  const last = lastDayOfMonth(x.getUTCFullYear(), x.getUTCMonth());
  const want = monthDay === -1 ? last : Math.min(monthDay, last);
  return x.getUTCDate() === want;
}

// ---------------------------------------------------------------------------
// The rule
// ---------------------------------------------------------------------------

/** Fill a rule's blanks from its start date, so every rule is fully specified. */
export function normalize(rule: RepeatRule, start: string): Required<Omit<RepeatRule, "months">> & { months: number[] } {
  const x = parse(start);
  return {
    freq: rule.freq,
    every: Math.max(1, Math.round(rule.every || 1)),
    weekdays: rule.weekdays?.length ? [...new Set(rule.weekdays)].sort() : [x.getUTCDay()],
    monthMode: rule.monthMode ?? "day",
    monthDay: rule.monthDay ?? x.getUTCDate(),
    nth: rule.nth ?? Math.min(4, Math.ceil(x.getUTCDate() / 7)),
    nthWeekday: rule.nthWeekday ?? x.getUTCDay(),
    month: rule.month ?? x.getUTCMonth() + 1,
    months: rule.months?.length ? [...new Set(rule.months)].sort((a, b) => a - b) : [],
    basis: rule.basis ?? "calendar",
  };
}

/** Is `d` an occurrence of the rule that started on `start`? */
export function occursOn(rule: RepeatRule, start: string, d: string): boolean {
  if (d < start) return false;
  const r = normalize(rule, start);
  const m = parse(d).getUTCMonth() + 1;
  if (r.months.length && !r.months.includes(m)) return false;
  switch (r.freq) {
    case "day":
      return daysBetween(start, d) % r.every === 0;
    case "week": {
      if (!r.weekdays.includes(weekdayOf(d))) return false;
      const weeks = daysBetween(weekStart(start), weekStart(d)) / 7;
      return weeks % r.every === 0;
    }
    case "month":
    case "year": {
      if (r.freq === "month") {
        if ((monthIndex(d) - monthIndex(start)) % r.every !== 0) return false;
      } else {
        const years = parse(d).getUTCFullYear() - parse(start).getUTCFullYear();
        if (m !== r.month || years % r.every !== 0) return false;
      }
      return r.monthMode === "nth" ? isNthWeekday(d, r.nth, r.nthWeekday) : isMonthDay(d, r.monthDay);
    }
  }
}

/** Twenty years of days is the furthest any rule here can need to look. */
const HORIZON_DAYS = 366 * 20;

/** The first occurrence strictly after `after` (or on `start` itself if `after` is before it). Null if none within 20 years. */
export function nextOccurrence(rule: RepeatRule, start: string, after: string): string | null {
  let d = after < start ? start : addDays(after, 1);
  for (let i = 0; i < HORIZON_DAYS; i++, d = addDays(d, 1)) if (occursOn(rule, start, d)) return d;
  return null;
}

/** Every occurrence from `from` to `to` inclusive, for the calendar. */
export function occurrencesBetween(rule: RepeatRule, start: string, from: string, to: string, limit = 400): string[] {
  const out: string[] = [];
  let d = from < start ? start : from;
  while (d <= to && out.length < limit) {
    if (occursOn(rule, start, d)) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

function ordinal(n: number): string {
  if (n === -1) return "last";
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function listWords(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}

/** Season as words: "Apr–Oct", or "Jan, Jun and Dec" when the months aren't a run. */
export function describeSeason(months: number[]): string {
  if (!months.length || months.length === 12) return "";
  const sorted = [...months].sort((a, b) => a - b);
  const run = sorted.every((m, i) => i === 0 || m === sorted[i - 1] + 1);
  if (run && sorted.length > 2) return `${MONTH_SHORT[sorted[0] - 1]}–${MONTH_SHORT[sorted[sorted.length - 1] - 1]}`;
  return listWords(sorted.map((m) => MONTH_SHORT[m - 1]));
}

/** The rule in plain words: "Every 2 weeks on Mon and Thu · Apr–Oct only". */
export function describeRule(rule: RepeatRule, start: string): string {
  const r = normalize(rule, start);
  const unit = r.freq;
  let s = r.every === 1 ? { day: "Every day", week: "Weekly", month: "Monthly", year: "Yearly" }[unit] : `Every ${r.every} ${unit}s`;
  if (unit === "week") s += ` on ${listWords(r.weekdays.map((w) => WEEKDAY_SHORT[w]))}`;
  if (unit === "month" || unit === "year") {
    const inMonth = unit === "year" ? ` of ${MONTH_SHORT[r.month - 1]}` : "";
    if (r.monthMode === "nth") s += ` on the ${ordinal(r.nth)} ${WEEKDAY_LONG[r.nthWeekday]}${inMonth}`;
    else if (r.monthDay === -1) s += ` on the last day${inMonth}`;
    else s += unit === "year" ? ` on ${MONTH_SHORT[r.month - 1]} ${r.monthDay}` : ` on the ${ordinal(r.monthDay)}`;
  }
  const season = describeSeason(r.months);
  if (season) s += ` · ${season} only`;
  if (r.basis === "completion") s += " · counted from when it was last done";
  return s;
}

// ---------------------------------------------------------------------------
// What the daily run does
// ---------------------------------------------------------------------------

export interface ScheduleClock {
  rule: RepeatRule;
  /** When the rule starts (its anchor). */
  startOn: string;
  /** The next occurrence not yet turned into a work order. */
  nextDueOn: string | null;
  leadDays: number;
  active: boolean;
}

/** The day a due date's work order appears: its due date less the lead days. */
export function createsOn(dueOn: string, leadDays: number): string {
  return addDays(dueOn, -leadDays);
}

export function isDue(s: ScheduleClock, today: string): boolean {
  return s.active && !!s.nextDueOn && createsOn(s.nextDueOn, s.leadDays) <= today;
}

/**
 * What one run does to a due schedule: which due date to create a work order
 * for, and the next one after it.
 *
 * If the run missed days (an outage, a schedule paused for a month), only the
 * LATEST missed occurrence gets a work order: four identical "check the
 * filter" jobs help nobody.
 *
 * A "completion" schedule returns nextDueOn null: its next date is set when
 * this work order is marked done (fromCompletion), so a late job pushes the
 * next one back.
 */
export function advance(s: ScheduleClock, today: string): { dueOn: string; nextDueOn: string | null } {
  let due = s.nextDueOn!;
  let next = nextOccurrence(s.rule, s.startOn, due);
  if (s.rule.basis === "completion") return { dueOn: due, nextDueOn: null };
  while (next && createsOn(next, s.leadDays) <= today) {
    due = next;
    next = nextOccurrence(s.rule, s.startOn, due);
  }
  return { dueOn: due, nextDueOn: next };
}

/**
 * For "completion" schedules: the job was done on `doneOn`, so the rule starts
 * again from that day. "Every 2 weeks" done on the 9th is next due the 23rd.
 */
export function fromCompletion(rule: RepeatRule, doneOn: string): { startOn: string; nextDueOn: string | null } {
  return { startOn: doneOn, nextDueOn: nextOccurrence(rule, doneOn, doneOn) };
}

/**
 * Skip the next date without making a job ("the vendor's coming next week
 * anyway"). A calendar job moves to its following date and stays in step; a
 * from-completion job counts one round on from the skipped date, as if it had
 * been done then. Null when there's nothing to skip (waiting on the last one).
 */
export function skipOne(s: ScheduleClock): { startOn: string; nextDueOn: string | null } | null {
  if (!s.nextDueOn) return null;
  if (s.rule.basis === "completion") return fromCompletion(s.rule, s.nextDueOn);
  return { startOn: s.startOn, nextDueOn: nextOccurrence(s.rule, s.startOn, s.nextDueOn) };
}

/** Upcoming due dates for the calendar, without creating anything. */
export function projected(s: ScheduleClock, from: string, to: string): string[] {
  if (!s.active || !s.nextDueOn) return [];
  if (s.rule.basis === "completion") return s.nextDueOn >= from && s.nextDueOn <= to ? [s.nextDueOn] : [];
  const start = s.nextDueOn > from ? s.nextDueOn : from;
  return occurrencesBetween(s.rule, s.startOn, start, to);
}

/** Check a rule from the form; returns an error message or null. */
export function validateRule(rule: RepeatRule): string | null {
  if (!FREQS.includes(rule.freq)) return "Pick how often it repeats.";
  if (!(rule.every >= 1 && rule.every <= 365)) return "Repeat every 1 to 365.";
  if (rule.weekdays?.some((w) => !(w >= 0 && w <= 6))) return "Pick days of the week.";
  if (rule.monthDay != null && !(rule.monthDay === -1 || (rule.monthDay >= 1 && rule.monthDay <= 31))) return "Pick a day of the month.";
  if (rule.nth != null && !(rule.nth === -1 || (rule.nth >= 1 && rule.nth <= 4))) return "Pick first to fourth, or last.";
  if (rule.nthWeekday != null && !(rule.nthWeekday >= 0 && rule.nthWeekday <= 6)) return "Pick a day of the week.";
  if (rule.month != null && !(rule.month >= 1 && rule.month <= 12)) return "Pick a month.";
  if (rule.months?.some((m) => !(m >= 1 && m <= 12))) return "Pick months for the season.";
  if (!["calendar", "completion"].includes(rule.basis)) return "Pick how the next date is counted.";
  return null;
}
