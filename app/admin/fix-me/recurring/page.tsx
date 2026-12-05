import Link from "next/link";
import { redirect } from "next/navigation";
import { Avatar, Empty } from "@/components/fix-me/bits";
import Icon from "@/components/fix-me/Icon";
import { listSchedules } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can, nameOf } from "@/lib/maintenance/rules";
import { addDays, describeRule } from "@/lib/maintenance/schedule";
import type { MxPerson, Schedule } from "@/lib/maintenance/types";

// Recurring jobs: every repeating piece of upkeep, grouped by when it's next
// due, each with a tear-off calendar leaf for its next date. Patrick keeps
// these; admins can too.
export const dynamic = "force-dynamic";
export const metadata = { title: "Recurring jobs" };

function Leaf({ date, today, paused }: { date: string | null; today: string; paused: boolean }) {
  if (!date)
    return (
      <span className="fx-leaf none" aria-hidden>
        <Icon name="repeat" />
      </span>
    );
  const [y, m, d] = date.split("-").map(Number);
  const mon = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  return (
    <span className={`fx-leaf${paused ? " paused" : date < today ? " late" : ""}`} aria-hidden>
      <span className="m">{mon}</span>
      <span className="d">{d}</span>
    </span>
  );
}

function Row({ s, people, today }: { s: Schedule; people: MxPerson[]; today: string }) {
  const who = s.assignee ? `For ${nameOf(s.assignee, people).split(" ")[0]}` : "Whoever's free";
  const date = s.active ? s.nextDueOn : null;
  return (
    <li className={`fx-rec${s.active ? "" : " paused"}`}>
      <Link href={`/admin/fix-me/recurring/${s.id}`} className="fx-rec-link">
        <Leaf date={date} today={today} paused={!s.active} />
        <span className="fx-row-main">
          <span className="fx-row-title">{s.title}</span>
          <span className="fx-rec-rule">{describeRule(s.rule, s.startOn)}</span>
          <span className="fx-row-meta">
            {(s.itemName || s.areaName) && <span>{s.itemName ?? s.areaName}</span>}
            <span>{who}</span>
            {s.leadDays > 0 && <span>Made {s.leadDays === 1 ? "a day" : `${s.leadDays} days`} early</span>}
          </span>
        </span>
        {s.assignee && <Avatar email={s.assignee} people={people} />}
      </Link>
    </li>
  );
}

export default async function RecurringPage({ searchParams }: { searchParams: Promise<{ added?: string }> }) {
  const [sp, ctx] = await Promise.all([searchParams, pageCtx()]);
  const added = Number(sp.added ?? NaN);
  if (!can(ctx.role, "plan", ctx.email)) redirect("/admin/fix-me/calendar");
  let list: Schedule[] = [];
  let failed = false;
  try {
    list = await listSchedules();
  } catch {
    failed = true;
  }
  const weekOut = addDays(ctx.today, 6);
  const byNext = (a: Schedule, b: Schedule) => (a.nextDueOn ?? "").localeCompare(b.nextDueOn ?? "") || a.title.localeCompare(b.title);
  const active = list.filter((s) => s.active);
  const groups: { title: string; note?: string; items: Schedule[] }[] = [
    { title: "This week", items: active.filter((s) => s.nextDueOn && s.nextDueOn <= weekOut).sort(byNext) },
    { title: "Later", items: active.filter((s) => s.nextDueOn && s.nextDueOn > weekOut).sort(byNext) },
    {
      title: "Waiting on the last one",
      note: "These count from when the last job is done. The next date is set once it's marked done.",
      items: active.filter((s) => !s.nextDueOn).sort(byNext),
    },
    { title: "Paused", note: "No jobs are made while paused.", items: list.filter((s) => !s.active).sort(byNext) },
  ].filter((g) => g.items.length);

  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/calendar" className="fx-back">
        ‹ Planner
      </Link>
      <div className="fx-headrow">
        <div>
          <h1 className="fx-h1">Recurring jobs</h1>
          <p className="fx-sub">Upkeep that makes its own jobs: septic, filters, cart service, anything on a schedule.</p>
        </div>
        <div className="fx-btns">
          <Link href="/admin/fix-me/recurring/new" className="fx-btn small">
            <Icon name="plus" /> Add recurring job
          </Link>
          <Link href="/admin/fix-me/recurring/checklist" className="fx-btn ghost small">
            <Icon name="checklist" /> Start from a checklist
          </Link>
        </div>
      </div>
      {Number.isFinite(added) && (
        <div className="fx-notice ok" role="status">
          {added === 0
            ? "Those were already recurring jobs, so nothing new was added."
            : `Added ${added} recurring ${added === 1 ? "job" : "jobs"}. Each makes its own job when it's due; open one to change its schedule.`}
        </div>
      )}
      {failed && <div className="fx-notice err">Couldn&apos;t load recurring jobs. Check your signal and refresh.</div>}
      {!failed && list.length === 0 ? (
        <Empty title="Nothing recurring yet" action={{ href: "/admin/fix-me/recurring/checklist", label: "Start from a checklist" }}>
          Set it once (&ldquo;septic every 2 weeks&rdquo;, &ldquo;ice machine filter every 6 months&rdquo;) and the job appears on its own when it&apos;s due.
          The checklist has the usual clubhouse, kitchen and cart upkeep ready to tick.
        </Empty>
      ) : (
        groups.map((g) => (
          <section key={g.title} className="fx-recgroup">
            <h2 className="fx-day-h">
              {g.title} <span className="count">{g.items.length}</span>
            </h2>
            {g.note && <p className="fx-hint fx-recnote">{g.note}</p>}
            <ul className="fx-plans">
              {g.items.map((s) => (
                <Row key={s.id} s={s} people={ctx.people} today={ctx.today} />
              ))}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}
