import Link from "next/link";
import { Empty, JobRow, Track } from "@/components/fix-me/bits";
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
  // The sign in the day band: for the team, the job you're on or else the one
  // next up; for a reporter, their latest open report and where it stands.
  const myJob = canWork ? working.find((w) => w.assignee === email) : undefined;
  const sign = team ? (myJob ?? line[0] ?? null) : null;
  const workingRest = myJob ? working.filter((w) => w.id !== myJob.id) : working;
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
  // The day band says where things stand in a sentence, each part a link to that list.
  const parts = (
    [
      { n: urgent.length, text: "urgent", href: "/admin/fix-me/jobs?f=urgent", u: true },
      { n: count("open"), text: "new", href: "/admin/fix-me/jobs?f=new" },
      { n: count("in_progress"), text: "being worked on", href: "/admin/fix-me/jobs?f=in_progress" },
      { n: count("on_hold"), text: "waiting", href: "/admin/fix-me/jobs?f=on_hold" },
      { n: overdue.length, text: "past the needed-by date", href: "/admin/fix-me/jobs?f=overdue", u: true },
    ] as { n: number; text: string; href: string; u?: boolean }[]
  ).filter((p) => p.n > 0);
  const sentence = (list: typeof parts) =>
    list.map((p, i) => (
      <span key={p.text}>
        {i > 0 && (i === list.length - 1 ? " and " : ", ")}
        <Link href={p.href} className={p.u ? "u" : undefined}>
          {p.n} {p.text}
        </Link>
      </span>
    ));
  const dateLine = new Date(`${today}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
  const mineOpen = myReports.filter((w) => isActive(w.status));
  const mySign = team ? null : (mineOpen[0] ?? null);
  const name = first.charAt(0).toUpperCase() + first.slice(1);
  const mineParts = (
    [
      { n: mineOpen.filter((w) => w.status === "open").length, text: "in line", href: "/admin/fix-me/jobs?f=reported" },
      { n: mineOpen.filter((w) => w.status === "in_progress").length, text: "being worked on", href: "/admin/fix-me/jobs?f=reported" },
      { n: mineOpen.filter((w) => w.status === "on_hold").length, text: "waiting", href: "/admin/fix-me/jobs?f=reported" },
    ] as { n: number; text: string; href: string; u?: boolean }[]
  ).filter((p) => p.n > 0);

  return (
    <>
      <section className={`fx-dayband${sign || mySign ? " has-sign" : ""}`} aria-label="Today">
        <div className="fx-dayband-inner">
          <div className="fx-dayband-text">
            <h1 className="date">{dateLine}</h1>
            {team ? (
              <p className="sum">{parts.length ? <>Open jobs: {sentence(parts)}.</> : "Nothing open. Every job on the property is done."}</p>
            ) : (
              <>
                <p className="sum">
                  Hi {name}.{" "}
                  {mineOpen.length ? (
                    <>
                      {mineOpen.length === 1 ? (
                        <>
                          Your report is <Link href={`/admin/fix-me/wo/${mineOpen[0].number}`}>{mineParts[0]?.text ?? "open"}</Link>.
                        </>
                      ) : (
                        <>
                          Your {mineOpen.length} open reports: {sentence(mineParts)}.
                        </>
                      )}
                    </>
                  ) : (
                    "Spot something broken? Send it to maintenance."
                  )}
                </p>
                <Link href="/admin/fix-me/report" className="fx-cta">
                  <Icon name="plus" /> Report a problem
                </Link>
              </>
            )}
          </div>
          {sign && (
            <div className="fx-sign">
              <JobRow wo={sign} people={people} today={today} />
              {canWork && <QuickStep wo={sign} />}
            </div>
          )}
          {mySign && (
            <div className="fx-sign">
              <JobRow wo={mySign} people={people} today={today} />
              <Track wo={mySign} people={people} me={email} today={today} />
            </div>
          )}
        </div>
      </section>
      <main className="fx-page wide">
        {failed && (
          <div className="fx-notice err">
            Fix Me can&apos;t reach its database right now, so this list may be out of date. Try again in a minute; if it keeps happening, tell Ian.
          </div>
        )}

        {team ? (
          <>
            <InstallCard vapidKey={vapidPublicKey()} />
            {/* On a desk: today's work on the left; what's waiting, planned and done on the right. */}
            <div className="fx-home-cols team">
              <div className="mine">
                {section(myJob ? "Also being worked on" : "Working on now", workingRest, "/admin/fix-me/jobs?f=in_progress", 6, canWork)}
                <QueueBoard
                  line={line}
                  hideFirst={!myJob && !!sign}
                  inbox={inbox}
                  people={people}
                  today={today}
                  canQueue={can(ctx.role, "queue", email)}
                  canWork={canWork}
                />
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
            <InstallCard vapidKey={vapidPublicKey()} />
            {/* On a desk: your reports and what's been fixed on the left, the team's line on the right. */}
            <div className="fx-home-cols">
              <div className="mine">
                {section("Your reports", mySign ? myReports.filter((w) => w.id !== mySign.id) : myReports, "/admin/fix-me/jobs?f=reported", 8)}
              </div>
              {line.length > 0 && <div className="line">{section("The team's queue", line, "/admin/fix-me/jobs?f=upnext", 6, false, email)}</div>}
              <div className="fixed">{section("Recently fixed", recentlyDone, "/admin/fix-me/jobs?f=done", 4)}</div>
            </div>
          </>
        )}
      </main>
    </>
  );
}
