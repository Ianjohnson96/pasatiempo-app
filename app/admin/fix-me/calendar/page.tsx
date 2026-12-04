import Link from "next/link";
import Icon from "@/components/fix-me/Icon";
import { shortDate } from "@/components/fix-me/bits";
import { listSchedules, listWorkOrders } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { isActive, isOverdue } from "@/lib/maintenance/rules";
import { addDays, projected, weekdayOf } from "@/lib/maintenance/schedule";
import type { Schedule, WorkOrder } from "@/lib/maintenance/types";

// The Planner: a month of upkeep. Real jobs that are due (solid), recurring
// jobs that haven't been created yet (dashed: what's coming), and overdue ones
// (red). Tap a day for its list. Admins reach recurring jobs and settings from
// here.
export const dynamic = "force-dynamic";
export const metadata = { title: "Planner" };

interface CalEvent {
  key: string;
  date: string;
  title: string;
  kind: "job" | "planned" | "late" | "done";
  href: string;
  area: string | null;
}

function monthLabel(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

function shiftMonth(m: string, n: number): string {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7);
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ m?: string; d?: string }> }) {
  const [sp, ctx] = await Promise.all([searchParams, pageCtx()]);
  const today = ctx.today;
  const month = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today.slice(0, 7);
  const first = `${month}-01`;
  const gridStart = addDays(first, -((weekdayOf(first) + 6) % 7)); // weeks start Monday
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const gridEnd = addDays(last, 6 - ((weekdayOf(last) + 6) % 7));
  const selected = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) ? sp.d : month === today.slice(0, 7) ? today : first;

  let jobs: WorkOrder[] = [];
  let schedules: Schedule[] = [];
  let failed = false;
  try {
    [jobs, schedules] = await Promise.all([listWorkOrders({ closedDays: 120 }), listSchedules()]);
  } catch {
    failed = true;
  }

  const events: CalEvent[] = [];
  const made = new Set(jobs.filter((w) => w.scheduleId && w.scheduledFor).map((w) => `${w.scheduleId}:${w.scheduledFor}`));
  for (const w of jobs) {
    if (!w.dueOn || w.dueOn < gridStart || w.dueOn > gridEnd || w.status === "cancelled") continue;
    events.push({
      key: w.id,
      date: w.dueOn,
      title: w.title,
      kind: w.status === "done" ? "done" : isOverdue(w, today) ? "late" : "job",
      href: `/admin/fix-me/wo/${w.number}`,
      area: w.areaName,
    });
  }
  for (const s of schedules) {
    const clock = { rule: s.rule, startOn: s.startOn, nextDueOn: s.nextDueOn, leadDays: s.leadDays, active: s.active };
    for (const d of projected(clock, gridStart < today ? today : gridStart, gridEnd)) {
      if (made.has(`${s.id}:${d}`)) continue;
      events.push({ key: `${s.id}:${d}`, date: d, title: s.title, kind: "planned", href: `/admin/fix-me/recurring/${s.id}`, area: s.areaName ?? s.itemName });
    }
  }
  const byDay = new Map<string, CalEvent[]>();
  for (const e of events) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);

  const days: string[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);
  const dayEvents = byDay.get(selected) ?? [];
  const openNoDate = jobs.filter((w) => isActive(w.status) && !w.dueOn).length;

  return (
    <main className="fx-page wide">
      <div className="fx-headrow">
        <div>
          <h1 className="fx-h1">Planner</h1>
          <p className="fx-sub">What&apos;s due, and the recurring upkeep coming up.</p>
        </div>
        <div className="fx-btns">
          {ctx.admin && (
            <Link href="/admin/fix-me/recurring" className="fx-btn small">
              <Icon name="repeat" /> Recurring jobs
            </Link>
          )}
          <Link href="/admin/fix-me/settings" className="fx-btn ghost small">
            <Icon name={ctx.admin ? "settings" : "bell"} /> {ctx.admin ? "Settings" : "My alerts"}
          </Link>
        </div>
      </div>
      {failed && <div className="fx-notice err">Couldn&apos;t load the planner. Check your signal and refresh.</div>}

      <div className="fx-cal-head">
        <Link className="fx-btn ghost small" href={`/admin/fix-me/calendar?m=${shiftMonth(month, -1)}`} aria-label="Previous month" scroll={false}>
          ‹
        </Link>
        <h2>{monthLabel(month)}</h2>
        {month !== today.slice(0, 7) && (
          <Link className="fx-btn ghost small" href="/admin/fix-me/calendar" scroll={false}>
            Today
          </Link>
        )}
        <Link className="fx-btn ghost small" href={`/admin/fix-me/calendar?m=${shiftMonth(month, 1)}`} aria-label="Next month" scroll={false}>
          ›
        </Link>
      </div>

      <div className="fx-cal">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="fx-cal-dow">
            {d}
          </div>
        ))}
        {days.map((d) => {
          const list = byDay.get(d) ?? [];
          const cls = ["fx-cal-day", d.slice(0, 7) !== month ? "out" : "", d === today ? "today" : ""].filter(Boolean).join(" ");
          return (
            <Link
              key={d}
              href={`/admin/fix-me/calendar?m=${month}&d=${d}`}
              className={cls}
              aria-pressed={d === selected}
              scroll={false}
              aria-label={`${shortDate(d)}: ${list.length} ${list.length === 1 ? "item" : "items"}`}
            >
              <span className="d">{Number(d.slice(8))}</span>
              {list.slice(0, 3).map((e) => (
                <span key={e.key} className={`fx-cal-ev${e.kind === "job" ? "" : ` ${e.kind}`}`}>
                  {e.title}
                </span>
              ))}
              {list.length > 3 && <span className="fx-cal-more">+{list.length - 3} more</span>}
            </Link>
          );
        })}
      </div>
      <div className="fx-legend">
        <span>Due</span>
        <span className="planned">Recurring, coming up</span>
        <span className="late">Overdue</span>
      </div>

      <div className="fx-agenda-date">{shortDate(selected)}</div>
      {dayEvents.length ? (
        <div className="fx-list">
          {dayEvents.map((e) => (
            <Link key={e.key} href={e.href} className="fx-row fx-item-row">
              <span className="fx-item-ico" style={e.kind === "late" ? { background: "var(--red-tint)", color: "var(--red)" } : undefined}>
                <Icon name={e.kind === "planned" ? "repeat" : e.kind === "done" ? "check" : "wrench"} />
              </span>
              <span className="fx-row-main">
                <span className="fx-row-title">{e.title}</span>
                <span className="fx-row-meta">
                  {e.area && <span>{e.area}</span>}
                  <span>{e.kind === "planned" ? "Recurring: created automatically" : e.kind === "late" ? "Overdue" : e.kind === "done" ? "Done" : "Due"}</span>
                </span>
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="fx-empty">Nothing due this day.</div>
      )}
      {openNoDate > 0 && (
        <p className="fx-hint" style={{ marginTop: 14 }}>
          {openNoDate} open {openNoDate === 1 ? "job has" : "jobs have"} no due date, so {openNoDate === 1 ? "it isn't" : "they aren't"} on the calendar.
        </p>
      )}
    </main>
  );
}
