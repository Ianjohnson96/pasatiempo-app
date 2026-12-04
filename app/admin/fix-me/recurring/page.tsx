import Link from "next/link";
import { redirect } from "next/navigation";
import { Empty, shortDate } from "@/components/fix-me/bits";
import Icon from "@/components/fix-me/Icon";
import { listSchedules } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { nameOf } from "@/lib/maintenance/rules";
import { describeRule } from "@/lib/maintenance/schedule";
import type { Schedule } from "@/lib/maintenance/types";

// Recurring jobs: every repeating piece of upkeep, what's next, and who owns it.
export const dynamic = "force-dynamic";
export const metadata = { title: "Recurring jobs" };

export default async function RecurringPage() {
  const ctx = await pageCtx();
  if (!ctx.admin) redirect("/admin/fix-me/calendar");
  let list: Schedule[] = [];
  let failed = false;
  try {
    list = await listSchedules();
  } catch {
    failed = true;
  }
  const active = list.filter((s) => s.active);
  const paused = list.filter((s) => !s.active);
  const row = (s: Schedule) => (
    <Link key={s.id} href={`/admin/fix-me/recurring/${s.id}`} className="fx-row fx-item-row">
      <span className="fx-item-ico">
        <Icon name="repeat" />
      </span>
      <span className="fx-row-main">
        <span className="fx-row-title">{s.title}</span>
        <span className="fx-row-meta">
          <span>{describeRule(s.rule, s.startOn)}</span>
          {(s.areaName || s.itemName) && <span>{s.itemName ?? s.areaName}</span>}
          <span>{s.assignee ? nameOf(s.assignee, ctx.people) : "Whole team"}</span>
        </span>
      </span>
      <span className="fx-row-side">
        {!s.active ? (
          <span className="fx-badge gray">Paused</span>
        ) : s.nextDueOn ? (
          <span className={`fx-badge${s.nextDueOn < ctx.today ? " red" : ""}`}>Next {shortDate(s.nextDueOn)}</span>
        ) : (
          <span className="fx-badge">Waiting on the last one</span>
        )}
      </span>
    </Link>
  );
  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/calendar" className="fx-back">
        ‹ Planner
      </Link>
      <div className="fx-headrow">
        <div>
          <h1 className="fx-h1">Recurring jobs</h1>
          <p className="fx-sub">Upkeep that makes its own work orders: septic, filters, cart service, anything on a schedule.</p>
        </div>
        <Link href="/admin/fix-me/recurring/new" className="fx-btn small">
          Add recurring job
        </Link>
      </div>
      {failed && <div className="fx-notice err">Couldn&apos;t load recurring jobs.</div>}
      {!failed && list.length === 0 ? (
        <Empty title="Nothing recurring yet" action={{ href: "/admin/fix-me/recurring/new", label: "Add the first one" }}>
          Set it once (&ldquo;septic every 2 weeks&rdquo;, &ldquo;ice machine filter every 6 months&rdquo;) and the job appears on its own when it&apos;s due.
        </Empty>
      ) : (
        <>
          {active.length > 0 && <div className="fx-list">{active.map(row)}</div>}
          {paused.length > 0 && (
            <>
              <h2 className="fx-h2">Paused</h2>
              <div className="fx-list">{paused.map(row)}</div>
            </>
          )}
        </>
      )}
    </main>
  );
}
