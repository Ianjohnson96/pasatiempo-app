import Link from "next/link";
import { Avatar, shortDate } from "@/components/fix-me/bits";
import Icon from "@/components/fix-me/Icon";
import PlanActions from "@/components/fix-me/PlanActions";
import { listSchedules, listWorkOrders } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { byDay, comingUp, dayLabel, overdueJobs, planEvents, type PlanEvent } from "@/lib/maintenance/planner";
import { can, isActive, nameOf } from "@/lib/maintenance/rules";
import { addDays, weekdayOf } from "@/lib/maintenance/schedule";
import type { MxPerson, Schedule, WorkOrder } from "@/lib/maintenance/types";

// The Planner: what's due and the upkeep that repeats. "Coming up" is the
// next two weeks, day by day, overdue first: what Patrick checks each
// morning. The month is for looking further ahead and planning a job on a
// day. A recurring job's next date can be made now or skipped from here.
// On a phone the two are tabs; on a wide screen they sit side by side.
export const dynamic = "force-dynamic";
export const metadata = { title: "Planner" };

const BASE = "/admin/fix-me/calendar";

function monthLabel(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

function shiftMonth(m: string, n: number): string {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7);
}

/** "Dec 7" from "2026-12-07". */
function monthDay(d: string): string {
  return shortDate(d).replace(/^\w+, /, "");
}

function PlanRow({ e, people, today, canPlan }: { e: PlanEvent; people: MxPerson[]; today: string; canPlan: boolean }) {
  const first = e.who ? nameOf(e.who, people).split(" ")[0] : null;
  const meta: { text: string; late?: boolean }[] = [];
  if (e.area) meta.push({ text: e.area });
  if (e.kind === "late") meta.push({ text: `Was due ${monthDay(e.date)}`, late: true });
  if (e.kind === "planned") {
    meta.push({ text: first ? `For ${first}` : "Whoever's free" });
    const on = e.appearsOn ? dayLabel(e.appearsOn, today) : null;
    meta.push({ text: on ? `On the board ${on === "Tomorrow" ? "tomorrow" : on}` : "Made on the day" });
  } else if (first && e.kind !== "done") meta.push({ text: `${first} has it` });
  if (e.kind === "done") meta.push({ text: "Done" });
  return (
    <li className={`fx-plan k-${e.kind}`}>
      <Link href={e.href} className="fx-plan-link">
        <span className="fx-plan-ico" aria-hidden>
          <Icon name={e.kind === "done" ? "check" : e.recurring ? "repeat" : "wrench"} />
        </span>
        <span className="fx-row-main">
          <span className="fx-row-title">
            {e.urgent && <span className="fx-prio urgent">Urgent</span>} {e.title}
          </span>
          <span className="fx-row-meta">
            {meta.map((m) => (
              <span key={m.text} className={m.late ? "late" : undefined}>
                {m.text}
              </span>
            ))}
          </span>
        </span>
        {e.who && e.kind !== "done" && <Avatar email={e.who} people={people} />}
      </Link>
      {canPlan && e.next && <PlanActions id={e.scheduleId!} title={e.title} dateLabel={shortDate(e.date)} />}
    </li>
  );
}

function DayHead({ d, today }: { d: string; today: string }) {
  const near = d === today || d === addDays(today, 1);
  return (
    <h2 className="fx-day-h">
      {dayLabel(d, today)}
      {near && <span className="sub">{shortDate(d)}</span>}
    </h2>
  );
}

export default async function PlannerPage({ searchParams }: { searchParams: Promise<{ m?: string; d?: string; v?: string }> }) {
  const [sp, ctx] = await Promise.all([searchParams, pageCtx()]);
  const today = ctx.today;
  const canPlan = can(ctx.role, "plan", ctx.email);
  const view = sp.v === "month" ? "month" : "list";
  const month = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today.slice(0, 7);
  const first = `${month}-01`;
  const gridStart = addDays(first, -((weekdayOf(first) + 6) % 7)); // weeks start Monday
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const gridEnd = addDays(last, 6 - ((weekdayOf(last) + 6) % 7));
  const selected = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) ? sp.d : month === today.slice(0, 7) ? today : first;
  const monthHref = (q: string) => `${BASE}?v=month&${q}`;
  const planHref = (d?: string) => `/admin/fix-me/report?plan=1${d ? `&due=${d}` : ""}`;

  let jobs: WorkOrder[] = [];
  let schedules: Schedule[] = [];
  let failed = false;
  try {
    [jobs, schedules] = await Promise.all([listWorkOrders({ closedDays: 120 }), listSchedules()]);
  } catch {
    failed = true;
  }

  const overdue = overdueJobs(jobs, today);
  const upcoming = byDay(comingUp(jobs, schedules, today, 14));
  const inMonth = new Map(byDay(planEvents(jobs, schedules, gridStart, gridEnd, today)));
  const days: string[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);
  const dayList = inMonth.get(selected) ?? [];
  const noDate = jobs.filter((w) => isActive(w.status) && !w.dueOn).length;

  return (
    <main className={`fx-page wide fx-planner view-${view}`}>
      <div className="fx-headrow">
        <div>
          <h1 className="fx-h1">Planner</h1>
          <p className="fx-sub">What&apos;s due over the next two weeks, and the upkeep that repeats.</p>
        </div>
        <div className="fx-btns">
          {canPlan && (
            <>
              <Link href={planHref()} className="fx-btn small">
                <Icon name="calendar" /> Plan a job
              </Link>
              <Link href="/admin/fix-me/recurring" className="fx-btn ghost small">
                <Icon name="repeat" /> Recurring jobs
              </Link>
            </>
          )}
          <Link href="/admin/fix-me/settings" className="fx-btn ghost small icon-only" aria-label={ctx.admin ? "Settings" : "My alerts"} title={ctx.admin ? "Settings" : "My alerts"}>
            <Icon name={ctx.admin ? "settings" : "bell"} />
          </Link>
        </div>
      </div>
      {failed && <div className="fx-notice err">Couldn&apos;t load the planner. Check your signal and refresh.</div>}

      <nav className="fx-viewtabs" aria-label="Planner view">
        <Link href={BASE} aria-current={view === "list" ? "page" : undefined} scroll={false}>
          Coming up
        </Link>
        <Link href={monthHref(`m=${month}`)} aria-current={view === "month" ? "page" : undefined} scroll={false}>
          Month
        </Link>
      </nav>

      <div className="fx-plan-grid">
        <section className="fx-plan-up" aria-label="Coming up">
          {overdue.length > 0 && (
            <div className="fx-day late">
              <h2 className="fx-day-h">
                Overdue <span className="count">{overdue.length}</span>
              </h2>
              <ul className="fx-plans">
                {overdue.map((e) => (
                  <PlanRow key={e.key} e={e} people={ctx.people} today={today} canPlan={canPlan} />
                ))}
              </ul>
            </div>
          )}
          {upcoming.map(([d, list]) => (
            <div key={d} className={`fx-day${d === today ? " today" : ""}`}>
              <DayHead d={d} today={today} />
              <ul className="fx-plans">
                {list.map((e) => (
                  <PlanRow key={e.key} e={e} people={ctx.people} today={today} canPlan={canPlan} />
                ))}
              </ul>
            </div>
          ))}
          {!failed && !upcoming.length && !overdue.length && (
            <div className="fx-empty">
              Nothing due in the next two weeks.
              {canPlan && (
                <>
                  {" "}
                  <Link href={planHref()}>Plan a job</Link> or <Link href="/admin/fix-me/recurring/new">add a recurring one</Link>.
                </>
              )}
            </div>
          )}
          {noDate > 0 && (
            <p className="fx-hint fx-plan-foot">
              {noDate} open {noDate === 1 ? "job has" : "jobs have"} no due date, so {noDate === 1 ? "it isn't" : "they aren't"} here. <Link href="/admin/fix-me/jobs">See all jobs</Link>
            </p>
          )}
        </section>

        <section className="fx-plan-month" aria-label={monthLabel(month)}>
          <div className="fx-cal-head">
            <Link className="fx-btn ghost small" href={monthHref(`m=${shiftMonth(month, -1)}`)} aria-label="Previous month" scroll={false}>
              ‹
            </Link>
            <h2>{monthLabel(month)}</h2>
            {month !== today.slice(0, 7) && (
              <Link className="fx-btn ghost small" href={monthHref(`m=${today.slice(0, 7)}`)} scroll={false}>
                This month
              </Link>
            )}
            <Link className="fx-btn ghost small" href={monthHref(`m=${shiftMonth(month, 1)}`)} aria-label="Next month" scroll={false}>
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
              const list = inMonth.get(d) ?? [];
              const cls = ["fx-cal-day", d.slice(0, 7) !== month ? "out" : "", d === today ? "today" : "", d < today ? "past" : ""].filter(Boolean).join(" ");
              return (
                <Link
                  key={d}
                  href={monthHref(`m=${month}&d=${d}`)}
                  className={cls}
                  aria-current={d === selected ? "date" : undefined}
                  scroll={false}
                  aria-label={`${shortDate(d)}: ${list.length} ${list.length === 1 ? "item" : "items"}`}
                >
                  <span className="d">{Number(d.slice(8))}</span>
                  {list.slice(0, 3).map((e) => (
                    <span key={e.key} className={`fx-cal-ev ${e.kind}`}>
                      {e.title}
                    </span>
                  ))}
                  {list.length > 3 && <span className="fx-cal-more">+{list.length - 3}</span>}
                </Link>
              );
            })}
          </div>
          <div className="fx-legend">
            <span>Due</span>
            <span className="planned">Recurring, coming up</span>
            <span className="late">Overdue</span>
          </div>

          <div className="fx-day picked">
            <DayHead d={selected} today={today} />
            {dayList.length ? (
              <ul className="fx-plans">
                {dayList.map((e) => (
                  <PlanRow key={e.key} e={e} people={ctx.people} today={today} canPlan={canPlan} />
                ))}
              </ul>
            ) : (
              <p className="fx-day-none">Nothing due.</p>
            )}
            {canPlan && selected >= today && (
              <Link href={planHref(selected)} className="fx-plan-add">
                <Icon name="plus" /> Plan a job for {shortDate(selected)}
              </Link>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
