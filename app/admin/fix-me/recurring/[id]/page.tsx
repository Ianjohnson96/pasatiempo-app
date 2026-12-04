import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { JobRow } from "@/components/fix-me/bits";
import ScheduleForm from "@/components/fix-me/ScheduleForm";
import { db, listAreas, listItems, listSchedules, toWorkOrder } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Recurring job" };

export default async function EditRecurringPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, ctx] = await Promise.all([params, pageCtx()]);
  if (!ctx.admin) redirect("/admin/fix-me/calendar");
  const [schedules, areas, items] = await Promise.all([listSchedules().catch(() => []), listAreas().catch(() => []), listItems().catch(() => [])]);
  const schedule = schedules.find((s) => s.id === id);
  if (!schedule) notFound();
  const { data } = await db()
    .from("work_orders")
    .select("*, area:areas(name, department), item:items(name)")
    .eq("schedule_id", id)
    .order("created_at", { ascending: false })
    .limit(12);
  const made = (data ?? []).map(toWorkOrder);
  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/recurring" className="fx-back">
        ‹ Recurring jobs
      </Link>
      <h1 className="fx-h1">{schedule.title}</h1>
      {!schedule.active && <div className="fx-notice">Paused. No jobs are created until it&apos;s resumed.</div>}
      <ScheduleForm schedule={schedule} areas={areas} items={items} people={ctx.people} today={ctx.today} />
      {made.length > 0 && (
        <>
          <h2 className="fx-h2">Jobs it has created</h2>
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
