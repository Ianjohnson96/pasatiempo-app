import { sendMail } from "@/lib/mail";
import { summaryEmail } from "./email";
import { clubToday, db, listPeople, listWorkOrders, toSchedule, toWorkOrder } from "./data";
import { notify } from "./notify";
import { isActive, isOverdue } from "./rules";
import { addDays, advance, isDue, nextOccurrence, weekdayOf } from "./schedule";
import { INCLUDE_LABEL, summaryDue, withDefaults, type MxSettings } from "./settings";
import { clubDay } from "./track";
import type { WorkOrder } from "./types";

// The daily run (app/api/cron/maintenance, early morning Pacific): turn due
// schedules into work orders, then send the summary email when it's due.
// Not a server action — the cron calls it, and runScheduleNow (an admin
// action) calls runSchedule.

export async function getSettings(): Promise<MxSettings> {
  const { data } = await db().from("settings").select("data").eq("id", 1).maybeSingle();
  return withDefaults(data?.data);
}

/**
 * Create one schedule's next work order. `force` (the "Create now" button)
 * makes it now even if it isn't due yet. Returns the new work order's number,
 * or null when nothing was due or it already existed.
 */
export async function runSchedule(id: string, opts: { force?: boolean; actor?: string | null; today?: string } = {}): Promise<number | null> {
  const today = opts.today ?? clubToday();
  const { data: row, error } = await db().from("schedules").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!row) throw new Error("That schedule no longer exists.");
  const s = toSchedule(row);
  if (!s.nextDueOn) {
    if (!opts.force) return null;
    throw new Error("This job is waiting for the last one to be marked done.");
  }
  const clock = { rule: s.rule, startOn: s.startOn, nextDueOn: s.nextDueOn, leadDays: s.leadDays, active: s.active };
  if (!opts.force && !isDue(clock, today)) return null;

  // Forced early: make the next occurrence now and move on exactly one step.
  const early = !!opts.force && !isDue(clock, today);
  const { dueOn, nextDueOn } = early
    ? { dueOn: s.nextDueOn, nextDueOn: s.rule.basis === "completion" ? null : nextOccurrence(s.rule, s.startOn, s.nextDueOn) }
    : advance(clock, today);

  const { data: wo, error: insErr } = await db()
    .from("work_orders")
    .insert({
      title: s.title,
      details: s.details,
      area_id: s.areaId,
      item_id: s.itemId,
      priority: s.priority,
      assignee_email: s.assignee,
      reported_by: opts.actor ?? "scheduled",
      due_on: dueOn,
      schedule_id: s.id,
      scheduled_for: dueOn,
    })
    .select("*, area:areas(name, department), item:items(name)")
    .maybeSingle();
  // The unique (schedule_id, scheduled_for) index: this occurrence already has its job.
  if (insErr && /duplicate|unique/i.test(insErr.message)) {
    await db().from("schedules").update({ next_due_on: nextDueOn, updated_at: new Date().toISOString() }).eq("id", s.id);
    return null;
  }
  if (insErr) throw insErr;

  const { error: evErr } = await db().from("events").insert({ work_order_id: wo!.id, kind: "created", actor: opts.actor ?? null, body: "Created from a recurring schedule" });
  if (evErr) console.error(`Recurring job #${wo!.number}: its "created" entry wasn't saved: ${evErr.message}`);
  const { error: advErr } = await db()
    .from("schedules")
    .update({ next_due_on: nextDueOn, last_created_on: today, updated_at: new Date().toISOString() })
    .eq("id", s.id);
  // The job exists; the unique index stops a second one tomorrow, but say so.
  if (advErr) console.error(`Recurring "${s.title}": next date not moved on: ${advErr.message}`);
  await notify({ kind: "scheduled" }, toWorkOrder(wo!), opts.actor ?? null);
  return Number(wo!.number);
}

export async function runDueSchedules(today = clubToday()): Promise<{ created: number; failed: number; errors: string[] }> {
  const { data, error } = await db().from("schedules").select("*").eq("active", true).not("next_due_on", "is", null);
  if (error) throw error;
  let created = 0;
  let failed = 0;
  const errors: string[] = [];
  for (const row of data ?? []) {
    const s = toSchedule(row);
    if (!isDue({ rule: s.rule, startOn: s.startOn, nextDueOn: s.nextDueOn, leadDays: s.leadDays, active: s.active }, today)) continue;
    try {
      if (await runSchedule(s.id, { today })) created += 1;
    } catch (e) {
      failed += 1;
      errors.push(`${s.title}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
    }
  }
  return { created, failed, errors };
}

// ---------------------------------------------------------------------------
// The summary email
// ---------------------------------------------------------------------------

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://app.pasatiempo.com").replace(/\/$/, "");
}


export interface SummarySection {
  key: keyof MxSettings["summary"]["include"];
  title: string;
  jobs: WorkOrder[];
}

/** What goes in the summary. Pure apart from its inputs, so the settings page can preview it. */
export function buildSummary(all: WorkOrder[], settings: MxSettings, today: string): SummarySection[] {
  const s = settings.summary;
  const periodStart = addDays(today, s.frequency === "daily" ? -1 : -7);
  // Club days (Pacific), not UTC days, or the evening's jobs land in two summaries.
  const inPeriod = (iso: string | null) => !!iso && clubDay(iso) >= periodStart;
  const sections: SummarySection[] = [
    { key: "overdue", title: INCLUDE_LABEL.overdue, jobs: all.filter((w) => isOverdue(w, today)) },
    { key: "urgent", title: INCLUDE_LABEL.urgent, jobs: all.filter((w) => isActive(w.status) && w.priority === "urgent") },
    { key: "dueSoon", title: INCLUDE_LABEL.dueSoon, jobs: all.filter((w) => isActive(w.status) && !!w.dueOn && w.dueOn >= today && w.dueOn <= addDays(today, 7)) },
    { key: "unassigned", title: INCLUDE_LABEL.unassigned, jobs: all.filter((w) => w.status === "open") },
    {
      key: "onHold",
      title: INCLUDE_LABEL.onHold,
      jobs: all.filter((w) => w.status === "on_hold" && (w.expectedOn ? w.expectedOn < today : clubDay(w.updatedAt) <= addDays(today, -s.holdDays))),
    },
    { key: "newWork", title: INCLUDE_LABEL.newWork, jobs: all.filter((w) => inPeriod(w.createdAt)) },
    { key: "finished", title: INCLUDE_LABEL.finished, jobs: all.filter((w) => w.status === "done" && inPeriod(w.doneAt)) },
  ];
  return sections.filter((x) => s.include[x.key]);
}

export async function sendSummaryIfDue(
  today = clubToday(),
  opts: { force?: boolean } = {},
): Promise<{ sent: number; failed: number; error?: string; skipped?: string }> {
  const settings = await getSettings();
  if (!opts.force && !summaryDue(settings.summary, today, weekdayOf(today))) return { sent: 0, failed: 0, skipped: "not due" };
  const [people, all] = await Promise.all([listPeople(), listWorkOrders({ closedDays: 14 })]);
  const want = settings.summary.recipients;
  const to = people
    .filter((p) => want === "everyone" || p.role === "admin" || (want === "team" && p.role === "tech"))
    .map((p) => p.email);
  const { data: prefs } = to.length ? await db().from("notify_prefs").select("email, digest").in("email", to) : { data: [] };
  const optedOut = new Set((prefs ?? []).filter((p) => p.digest === false).map((p) => String(p.email)));
  const sections = buildSummary(all, settings, today);
  const names = (e: string | null) => (e ? people.find((p) => p.email === e)?.name || e.split("@")[0] : "Unassigned");
  const mail = summaryEmail(sections, today, names, siteUrl(), settings.summary.frequency === "daily" ? "daily" : "weekly", settings.emails);
  const list = to.filter((e) => !optedOut.has(e));
  let sent = 0;
  let error: string | undefined;
  for (const email of list) {
    const err = await sendMail({ to: email, subject: mail.subject, html: mail.html, text: mail.text });
    if (!err) sent += 1;
    else error ??= err;
  }
  const failed = list.length - sent;
  // Marked as sent only if it reached someone (or there was no one to send
  // to): when every send failed, tomorrow's run tries again.
  if (!opts.force && (sent > 0 || list.length === 0)) {
    // Re-read, so an admin's settings change since the start isn't undone.
    const { data: fresh } = await db().from("settings").select("data").eq("id", 1).maybeSingle();
    const data = (fresh?.data ?? {}) as Record<string, unknown>;
    const summary = (data.summary ?? {}) as Record<string, unknown>;
    const { error: stampErr } = await db()
      .from("settings")
      .update({ data: { ...data, summary: { ...summary, lastSentOn: today } }, updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (stampErr) console.error(`Fix Me summary went out but wasn't marked sent: ${stampErr.message}`);
  }
  if (error) console.error(`Fix Me summary: ${failed} of ${list.length} failed: ${error}`);
  return { sent, failed, error };
}
