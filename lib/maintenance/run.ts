import { sendMail } from "@/lib/mail";
import { clubToday, db, listPeople, listWorkOrders, toSchedule, toWorkOrder } from "./data";
import { notify } from "./notify";
import { isActive, isOverdue } from "./rules";
import { addDays, advance, isDue, nextOccurrence, weekdayOf } from "./schedule";
import { INCLUDE_LABEL, summaryDue, withDefaults, type MxSettings } from "./settings";
import { PRIORITY_LABEL, STATUS_LABEL, type WorkOrder } from "./types";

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

  await db().from("events").insert({ work_order_id: wo!.id, kind: "created", actor: opts.actor ?? null, body: "Created from a recurring schedule" });
  await db()
    .from("schedules")
    .update({ next_due_on: nextDueOn, last_created_on: today, updated_at: new Date().toISOString() })
    .eq("id", s.id);
  await notify({ kind: "scheduled" }, toWorkOrder(wo!), opts.actor ?? null);
  return Number(wo!.number);
}

export async function runDueSchedules(today = clubToday()): Promise<{ created: number; failed: number }> {
  const { data, error } = await db().from("schedules").select("*").eq("active", true).not("next_due_on", "is", null);
  if (error) throw error;
  let created = 0;
  let failed = 0;
  for (const row of data ?? []) {
    const s = toSchedule(row);
    if (!isDue({ rule: s.rule, startOn: s.startOn, nextDueOn: s.nextDueOn, leadDays: s.leadDays, active: s.active }, today)) continue;
    try {
      if (await runSchedule(s.id, { today })) created += 1;
    } catch {
      failed += 1;
    }
  }
  return { created, failed };
}

// ---------------------------------------------------------------------------
// The summary email
// ---------------------------------------------------------------------------

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://pasatiempo-app.vercel.app").replace(/\/$/, "");
}

function esc(t: string): string {
  return t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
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
  const inPeriod = (iso: string | null) => !!iso && iso.slice(0, 10) >= periodStart;
  const sections: SummarySection[] = [
    { key: "overdue", title: INCLUDE_LABEL.overdue, jobs: all.filter((w) => isOverdue(w, today)) },
    { key: "urgent", title: INCLUDE_LABEL.urgent, jobs: all.filter((w) => isActive(w.status) && w.priority === "urgent") },
    { key: "dueSoon", title: INCLUDE_LABEL.dueSoon, jobs: all.filter((w) => isActive(w.status) && !!w.dueOn && w.dueOn >= today && w.dueOn <= addDays(today, 7)) },
    { key: "unassigned", title: INCLUDE_LABEL.unassigned, jobs: all.filter((w) => w.status === "open") },
    {
      key: "onHold",
      title: INCLUDE_LABEL.onHold,
      jobs: all.filter((w) => w.status === "on_hold" && (w.expectedOn ? w.expectedOn < today : w.updatedAt.slice(0, 10) <= addDays(today, -s.holdDays))),
    },
    { key: "newWork", title: INCLUDE_LABEL.newWork, jobs: all.filter((w) => inPeriod(w.createdAt)) },
    { key: "finished", title: INCLUDE_LABEL.finished, jobs: all.filter((w) => w.status === "done" && inPeriod(w.doneAt)) },
  ];
  return sections.filter((x) => s.include[x.key]);
}

function summaryHtml(sections: SummarySection[], today: string, names: (e: string | null) => string): string {
  const base = siteUrl();
  const body = sections
    .map((sec) => {
      const rows = sec.jobs.length
        ? sec.jobs
            .slice(0, 25)
            .map(
              (w) => `<tr><td style="padding:6px 8px 6px 0;vertical-align:top"><a href="${base}/admin/fix-me/wo/${w.number}" style="color:#2f3a20">#${w.number}</a></td>
<td style="padding:6px 8px 6px 0">${esc(w.title)}<br><span style="color:#6b6a5c;font-size:12px">${esc(w.areaName ?? "")} · ${PRIORITY_LABEL[w.priority]} · ${STATUS_LABEL[w.status]}${w.assignee && w.status === "in_progress" ? ` · ${esc(names(w.assignee))}` : ""}${w.status === "on_hold" && w.holdReason ? ` · ${esc(w.holdReason)}` : ""}${w.status === "on_hold" && w.expectedOn ? ` · expected ${w.expectedOn}` : w.dueOn ? ` · needed by ${w.dueOn}` : ""}</span></td></tr>`,
            )
            .join("")
        : `<tr><td style="color:#6b6a5c;padding:4px 0">None.</td></tr>`;
      return `<h3 style="font-size:15px;margin:22px 0 6px;color:#2f3a20">${esc(sec.title)} (${sec.jobs.length})</h3><table style="border-collapse:collapse;font-size:14px">${rows}</table>`;
    })
    .join("");
  return `<div style="font-family:Georgia,serif;color:#1f2419;max-width:600px">
<p style="font-size:20px;margin:0 0 4px"><strong>Fix Me summary</strong></p>
<p style="color:#6b6a5c;margin:0 0 8px">${today}</p>${body}
<p style="margin-top:26px"><a href="${base}/admin/fix-me" style="background:#4b5a33;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-family:system-ui,sans-serif;font-size:14px">Open Fix Me</a></p>
<p style="color:#6b6a5c;font-size:12px">Change what this includes, or when it comes, in Fix Me → Settings.</p></div>`;
}

export async function sendSummaryIfDue(today = clubToday(), opts: { force?: boolean } = {}): Promise<{ sent: number; skipped?: string }> {
  const settings = await getSettings();
  if (!opts.force && !summaryDue(settings.summary, today, weekdayOf(today))) return { sent: 0, skipped: "not due" };
  const [people, all] = await Promise.all([listPeople(), listWorkOrders({ closedDays: 14 })]);
  const want = settings.summary.recipients;
  const to = people
    .filter((p) => want === "everyone" || p.role === "admin" || (want === "team" && p.role === "tech"))
    .map((p) => p.email);
  const { data: prefs } = to.length ? await db().from("notify_prefs").select("email, digest").in("email", to) : { data: [] };
  const optedOut = new Set((prefs ?? []).filter((p) => p.digest === false).map((p) => String(p.email)));
  const sections = buildSummary(all, settings, today);
  const names = (e: string | null) => (e ? people.find((p) => p.email === e)?.name || e.split("@")[0] : "Unassigned");
  const html = summaryHtml(sections, today, names);
  const text = sections.map((s) => `${s.title} (${s.jobs.length})\n` + s.jobs.slice(0, 25).map((w) => `  #${w.number} ${w.title}`).join("\n")).join("\n\n");
  let sent = 0;
  for (const email of to.filter((e) => !optedOut.has(e))) {
    const err = await sendMail({ to: email, subject: `Fix Me summary · ${sections.reduce((n, s) => n + s.jobs.length, 0)} items`, html, text });
    if (!err) sent += 1;
  }
  if (!opts.force) {
    await db()
      .from("settings")
      .update({ data: { ...settings, summary: { ...settings.summary, lastSentOn: today } }, updated_at: new Date().toISOString() })
      .eq("id", 1);
  }
  return { sent };
}
