import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { JobRow, shortDate } from "@/components/fix-me/bits";
import ScheduleForm from "@/components/fix-me/ScheduleForm";
import { listAreas, listItems, listScheduleJobs, listSchedules } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can, nameOf } from "@/lib/maintenance/rules";
import { createsOn } from "@/lib/maintenance/schedule";

export const dynamic = "force-dynamic";
export const metadata = { title: "Recurring job" };

export default async function EditRecurringPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, ctx] = await Promise.all([params, pageCtx()]);
  if (!can(ctx.role, "plan", ctx.email)) redirect("/admin/fix-me/calendar");
  const [schedules, areas, items, made] = await Promise.all([
    listSchedules().catch(() => []),
    listAreas().catch(() => []),
    listItems().catch(() => []),
    listScheduleJobs(id).catch(() => []),
  ]);
  const schedule = schedules.find((s) => s.id === id);
  if (!schedule) notFound();
  const techs = ctx.people.filter((p) => p.role === "tech");
  const next = schedule.active ? schedule.nextDueOn : null;
  const appears = next && schedule.leadDays ? createsOn(next, schedule.leadDays) : null;
  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/recurring" className="fx-back">
        ‹ Recurring jobs
      </Link>
      <h1 className="fx-h1">{schedule.title}</h1>
      <p className="fx-sub">
        {!schedule.active
          ? "Paused. No jobs are made until it's resumed."
          : next
            ? `Next due ${shortDate(next)}${appears && appears > ctx.today ? `, on the board ${shortDate(appears)}` : ""}. ${schedule.assignee ? `For ${nameOf(schedule.assignee, ctx.people).split(" ")[0]}.` : "For whoever's free."}`
            : "Waiting on the last job to be marked done; the next date counts from then."}
      </p>
      <ScheduleForm schedule={schedule} areas={areas} items={items} techs={techs} today={ctx.today} />
      {made.length > 0 && (
        <>
          <h2 className="fx-h2">Jobs it has made</h2>
          <div className="fx-list">
            {made.map((w) => (
              <JobRow key={w.id} wo={w} people={ctx.people} today={ctx.today} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
