import { cleanOverrides, type EmailCopyOverrides } from "./email-copy";
import type { Priority } from "./types";

// Fix Me's settings (one row in maintenance.settings). Defaults live here so
// an empty row, or a setting added later, always has a sensible value.

export type SummaryFrequency = "off" | "daily" | "weekly";
export type SummaryRecipients = "team" | "admins" | "everyone";

export interface SummarySettings {
  frequency: SummaryFrequency;
  /** Weekly: 0 = Sunday … 6 = Saturday. */
  weekday: number;
  recipients: SummaryRecipients;
  include: {
    overdue: boolean;
    dueSoon: boolean;
    urgent: boolean;
    onHold: boolean;
    unassigned: boolean;
    newWork: boolean;
    finished: boolean;
  };
  /** Jobs on hold longer than this are called out. */
  holdDays: number;
  /** Set by the run, so a second run on the same day sends nothing. */
  lastSentOn?: string | null;
}

export interface MxSettings {
  summary: SummarySettings;
  /** Days after reporting a job is due, by priority, when the reporter sets no date. Null = no due date. */
  dueDays: Record<Priority, number | null>;
  /** The admins' wording for the emails (Settings → Emails): only the parts they changed. */
  emails?: EmailCopyOverrides;
}

export const DEFAULT_SETTINGS: MxSettings = {
  summary: {
    frequency: "weekly",
    weekday: 1,
    recipients: "team",
    include: { overdue: true, dueSoon: true, urgent: true, onHold: true, unassigned: true, newWork: true, finished: true },
    holdDays: 7,
    lastSentOn: null,
  },
  // No due date unless the reporter picks one (Ian, Dec 5). Admins can still
  // set a standard target per urgency in Settings.
  dueDays: { urgent: null, high: null, normal: null, low: null },
};

export const INCLUDE_LABEL: Record<keyof SummarySettings["include"], string> = {
  overdue: "Overdue jobs",
  dueSoon: "Due in the next 7 days",
  urgent: "Open urgent jobs",
  onHold: "Waiting too long, or past the expected date",
  // Stored key kept from v1 (saved settings use it); it now means "not started".
  unassigned: "New jobs not started yet",
  newWork: "New this period",
  finished: "Finished this period",
};

export const RECIPIENTS_LABEL: Record<SummaryRecipients, string> = {
  team: "Maintenance team and admins",
  admins: "Admins only",
  everyone: "Everyone with Fix Me access",
};

/** Settings from the database, with defaults filled in for anything missing. */
export function withDefaults(raw: unknown): MxSettings {
  const r = (raw ?? {}) as Partial<MxSettings>;
  const sum = (r.summary ?? {}) as Partial<SummarySettings>;
  return {
    summary: {
      ...DEFAULT_SETTINGS.summary,
      ...sum,
      include: { ...DEFAULT_SETTINGS.summary.include, ...(sum.include ?? {}) },
    },
    dueDays: { ...DEFAULT_SETTINGS.dueDays, ...(r.dueDays ?? {}) },
    emails: (() => {
      const c = cleanOverrides(r.emails);
      return c.ok ? c.value : {};
    })(),
  };
}

/** Is a summary due today? Weekly ones go on their weekday; never twice in a day. */
export function summaryDue(s: SummarySettings, today: string, weekdayToday: number): boolean {
  if (s.frequency === "off") return false;
  if (s.lastSentOn === today) return false;
  return s.frequency === "daily" || weekdayToday === s.weekday;
}
