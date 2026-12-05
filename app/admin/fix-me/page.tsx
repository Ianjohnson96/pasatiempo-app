import Link from "next/link";
import { Empty, JobRow } from "@/components/fix-me/bits";
import Icon from "@/components/fix-me/Icon";
import InstallCard from "@/components/fix-me/InstallCard";
import QueueBoard, { QuickStep } from "@/components/fix-me/QueueBoard";
import { listSchedules, listWorkOrders } from "@/lib/maintenance/data";
import { vapidPublicKey } from "@/lib/maintenance/notify";
import { pageCtx } from "@/lib/maintenance/page";
import { comingUp, dayLabel } from "@/lib/maintenance/planner";
import { inLine } from "@/lib/maintenance/queue";
import { can, isActive, isOverdue } from "@/lib/maintenance/rules";
import type { Schedule, WorkOrder } from "@/lib/maintenance/types";

// Home: your day at a glance. For the maintenance team (Patrick and his
// assistant) and the admins: what they're working on now, the queue in the
// order they'll take jobs, new jobs not queued yet, and what's waiting. For reporters, where the things they sent in stand (seen? on it?
// waiting on parts?) — the question this app exists to answer without a call.
export const dynamic = "force-dynamic";

export default async function FixMeHome() {
  const ctx = await pageCtx();
  let all: WorkOrder[] = [];
  let schedules: Schedule[] = [];
  let failed = false;
  // Patrick runs the Planner, so the team's home shows what's planned this week.
  const canPlan = can(ctx.role, "plan", ctx.email);
  try {
    [all, schedules] = await Promise.all([listWorkOrders(), canPlan ? listSchedules().catch(() => []) : Promise.resolve([])]);
  } catch {
    failed = true;
  }
  const { email, today, people, team } = ctx;
  const open = all.filter((w) => isActive(w.status));
  const urgent = open.filter((w) => w.priority === "urgent");
  const overdue = open.filter((w) => isOverdue(w, today));
  // The queue is the order the techs will take jobs in; new jobs not in it yet
  // are their inbox. Urgent ones are queued first automatically.
  const line = inLine(open);
  const inbox = open.filter((w) => w.status === "open" && w.queuePos == null);
  const working = open.filter((w) => w.status === "in_progress");
  const waiting = open.filter((w) => w.status === "on_hold");
  const myReports = all.filter((w) => w.reportedBy === email).slice(0, 8);
  const recentlyDone = all.filter((w) => w.status === "done").slice(0, 5);
  const first = (ctx.name || email).split(/[\s@]/)[0];
  // Recurring jobs due in the next 7 days that haven't made their job yet (jobs already made are in the queue).
  const planned = canPlan ? comingUp(all, schedules, today, 7).filter((e) => e.kind === "planned") : [];

  const canWork = can(ctx.role, "status", email);
  const section = (title: string, list: WorkOrder[], more?: string, max = 6, quick = false, markMine?: string) =>
    list.length > 0 && (
      <>
        <h2 className="fx-h2">
          {title} <span className="count">{list.length}</span>
          {more && list.length > max && (
            <Link className="more" href={more}>
              See all
            </Link>
          )}
        </h2>
        <div className="fx-list">
          {list.slice(0, max).map((w) =>
            quick ? (
              <div key={w.id} className="fx-qitem">
                <JobRow wo={w} people={people} today={today} />
                <QuickStep wo={w} />
              </div>
            ) : (
              <JobRow key={w.id} wo={w} people={people} today={today} mine={!!markMine && w.reportedBy === markMine} />
            ),
          )}
        </div>
      </>
    );

  const count = (st: string) => open.filter((w) => w.status === st).length;
  const board = [
    { key: "urgent", n: urgent.length, label: "Urgent", href: "/admin/fix-me/jobs?f=urgent" },
    { key: "new", n: count("open"), label: "New", href: "/admin/fix-me/jobs?f=new" },
    { key: "working", n: count("in_progress"), label: "Working", href: "/admin/fix-me/jobs?f=in_progress" },
    { key: "waiting", n: count("on_hold"), label: "Waiting", href: "/admin/fix-me/jobs?f=on_hold" },
  ];
  const mineOpen = myReports.filter((w) => isActive(w.status));

  return (
    <main className="fx-page wide">
      {failed && (
        <div className="fx-notice err">
          Fix Me can&apos;t reach its database right now, so this list may be out of date. Try again in a minute; if it keeps happening, tell Ian.
        </div>
      )}

      {team ? (
        <>
          <h1 className="fx-h1">Open jobs</h1>
          <nav className="fx-board" aria-label="Open jobs by stage">
            {board.map((b) => (
              <Link key={b.key} href={b.href} className={`${b.key}${b.n ? "" : " zero"}`}>
                <span className="n">{b.n}</span>
                <span className="l">{b.label}</span>
              </Link>
            ))}
          </nav>
          {overdue.length > 0 && (
            <p className="fx-board-note">
              <Link href="/admin/fix-me/jobs?f=overdue">
                {overdue.length} past {overdue.length === 1 ? "its" : "their"} needed-by date
              </Link>
            </p>
          )}
          <InstallCard vapidKey={vapidPublicKey()} />
          {/* On a desk: today's work on the left; what's waiting, planned and done on the right. */}
          <div className="fx-home-cols team">
            <div className="mine">
              {section("Working on now", working, "/admin/fix-me/jobs?f=in_progress", 6, canWork)}
              <QueueBoard line={line} inbox={inbox} people={people} today={today} canQueue={can(ctx.role, "queue", email)} canWork={canWork} />
            </div>
            <div className="line">
              {section("Waiting", waiting, "/admin/fix-me/jobs?f=on_hold")}
              {planned.length > 0 && (
                <>
                  <h2 className="fx-h2">
                    Planned this week <span className="count">{planned.length}</span>
                    <Link className="more" href="/admin/fix-me/calendar">
                      Planner
                    </Link>
                  </h2>
                  <ul className="fx-list fx-planned">
                    {planned.slice(0, 6).map((e) => (
                      <li key={e.key}>
                        <Link href={e.href} className="fx-row">
                          <span className="day">{dayLabel(e.date, today)}</span>
                          <span className="fx-row-main">
                            <span className="fx-row-title">{e.title}</span>
                            <span className="fx-row-meta">
                              {e.area && <span>{e.area}</span>}
                              <span>{e.who ? `For ${(people.find((p) => p.email === e.who)?.name ?? e.who).split(" ")[0]}` : "Whoever's free"}</span>
                            </span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <div className="fixed">{section("Recently fixed", recentlyDone, "/admin/fix-me/jobs?f=done", 4)}</div>
          </div>
          {!failed && open.length === 0 && (
            <div style={{ marginTop: 20 }}>
              <Empty title="Nothing open" action={{ href: "/admin/fix-me/report", label: "Report a problem" }}>
                Every job on the property is done. New reports show up here, and on your phone if alerts are on.
              </Empty>
            </div>
          )}
        </>
      ) : (
        <>
          <h1 className="fx-h1">Hi {first.charAt(0).toUpperCase() + first.slice(1)}</h1>
          <p className="fx-sub" style={{ marginBottom: 0 }}>
            {mineOpen.length
              ? `You have ${mineOpen.length} open ${mineOpen.length === 1 ? "report" : "reports"}.`
              : "Spot something broken? Send it to maintenance."}
          </p>
          <Link href="/admin/fix-me/report" className="fx-cta">
            <Icon name="plus" /> Report a problem
          </Link>
          <InstallCard vapidKey={vapidPublicKey()} />
          {/* On a desk: your reports and what's been fixed on the left, the team's line on the right. */}
          <div className="fx-home-cols">
            <div className="mine">{section("Your reports", myReports, "/admin/fix-me/jobs?f=reported", 8)}</div>
            {line.length > 0 && <div className="line">{section("The team's queue", line, "/admin/fix-me/jobs?f=upnext", 6, false, email)}</div>}
            <div className="fixed">{section("Recently fixed", recentlyDone, "/admin/fix-me/jobs?f=done", 4)}</div>
          </div>
        </>
      )}
    </main>
  );
}
