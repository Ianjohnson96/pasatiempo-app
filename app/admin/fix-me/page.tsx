import Link from "next/link";
import { Empty, JobRow } from "@/components/fix-me/bits";
import InstallCard from "@/components/fix-me/InstallCard";
import { listWorkOrders } from "@/lib/maintenance/data";
import { vapidPublicKey } from "@/lib/maintenance/notify";
import { pageCtx } from "@/lib/maintenance/page";
import { isActive, isOverdue } from "@/lib/maintenance/rules";
import type { WorkOrder } from "@/lib/maintenance/types";

// Home: your day at a glance. For the maintenance team (Patrick and his
// assistant), what's urgent, what's new, what they're working on and what's
// waiting. For reporters, where the things they sent in stand (seen? on it?
// waiting on parts?) — the question this app exists to answer without a call.
export const dynamic = "force-dynamic";

function greeting(): string {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "America/Los_Angeles" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function FixMeHome() {
  const ctx = await pageCtx();
  let all: WorkOrder[] = [];
  let failed = false;
  try {
    all = await listWorkOrders();
  } catch {
    failed = true;
  }
  const { email, today, people, team } = ctx;
  const open = all.filter((w) => isActive(w.status));
  const urgent = open.filter((w) => w.priority === "urgent");
  const overdue = open.filter((w) => isOverdue(w, today));
  const fresh = open.filter((w) => w.status === "open" && w.priority !== "urgent");
  const working = open.filter((w) => w.status === "in_progress" && w.priority !== "urgent");
  const waiting = open.filter((w) => w.status === "on_hold" && w.priority !== "urgent");
  const myReports = all.filter((w) => w.reportedBy === email).slice(0, 8);
  const recentlyDone = all.filter((w) => w.status === "done").slice(0, 5);
  const first = (ctx.name || email).split(/[\s@]/)[0];

  const section = (title: string, list: WorkOrder[], more?: string, max = 6) =>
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
          {list.slice(0, max).map((w) => (
            <JobRow key={w.id} wo={w} people={people} today={today} />
          ))}
        </div>
      </>
    );

  return (
    <main className="fx-page">
      <h1 className="fx-h1">
        {greeting()}, {first.charAt(0).toUpperCase() + first.slice(1)}
      </h1>
      <p className="fx-sub">
        {team
          ? open.length
            ? [
                urgent.length && `${urgent.length} urgent`,
                `${open.filter((w) => w.status === "open").length} new`,
                `${open.filter((w) => w.status === "on_hold").length} waiting`,
                overdue.length && `${overdue.length} overdue`,
              ]
                .filter(Boolean)
                .join(" · ")
            : "Nothing open right now."
          : "Report what's broken, and see where your reports stand."}
      </p>

      {failed && (
        <div className="fx-notice err">
          Couldn&apos;t reach the Fix Me database. If this is new, run supabase/migration-maintenance.sql and add <code>maintenance</code> to the exposed schemas.
        </div>
      )}

      <InstallCard vapidKey={vapidPublicKey()} />

      <div className="fx-stats">
        <Link href="/admin/fix-me/jobs?f=open" className="fx-stat">
          <div className="n">{open.length}</div>
          <div className="l">Open</div>
        </Link>
        <Link href="/admin/fix-me/jobs?f=urgent" className={`fx-stat${urgent.length ? " alert" : ""}`}>
          <div className="n">{urgent.length}</div>
          <div className="l">Urgent</div>
        </Link>
        {team ? (
          <>
            <Link href="/admin/fix-me/jobs?f=new" className="fx-stat">
              <div className="n">{open.filter((w) => w.status === "open").length}</div>
              <div className="l">New</div>
            </Link>
            <Link href="/admin/fix-me/jobs?f=on_hold" className="fx-stat">
              <div className="n">{open.filter((w) => w.status === "on_hold").length}</div>
              <div className="l">Waiting</div>
            </Link>
          </>
        ) : (
          <>
            <Link href="/admin/fix-me/jobs?f=overdue" className="fx-stat">
              <div className="n">{overdue.length}</div>
              <div className="l">Overdue</div>
            </Link>
            <Link href="/admin/fix-me/jobs?f=reported" className="fx-stat">
              <div className="n">{myReports.filter((w) => isActive(w.status)).length}</div>
              <div className="l">My reports</div>
            </Link>
          </>
        )}
      </div>

      {team ? (
        <>
          {section("Urgent", urgent, "/admin/fix-me/jobs?f=urgent")}
          {section("New", fresh, "/admin/fix-me/jobs?f=new")}
          {section("Working on it", working, "/admin/fix-me/jobs?f=in_progress")}
          {section("Waiting", waiting, "/admin/fix-me/jobs?f=on_hold")}
          {!failed && open.length === 0 && (
            <div style={{ marginTop: 20 }}>
              <Empty title="All clear" action={{ href: "/admin/fix-me/report", label: "Report a problem" }}>
                Nothing open anywhere on the property.
              </Empty>
            </div>
          )}
        </>
      ) : (
        <>
          {section("Urgent right now", urgent, "/admin/fix-me/jobs?f=urgent", 3)}
          {myReports.length ? (
            section("Your reports", myReports, "/admin/fix-me/jobs?f=reported", 8)
          ) : (
            <div style={{ marginTop: 20 }}>
              <Empty title="Spotted something broken?" action={{ href: "/admin/fix-me/report", label: "Report a problem" }}>
                Snap a photo, say what&apos;s wrong, and it goes straight to the maintenance team.
              </Empty>
            </div>
          )}
        </>
      )}
      {section("Recently fixed", recentlyDone, "/admin/fix-me/jobs?f=done", 5)}
    </main>
  );
}
