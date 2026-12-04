import Link from "next/link";
import { redirect } from "next/navigation";
import ScheduleForm from "@/components/fix-me/ScheduleForm";
import { listAreas, listItems } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add recurring job" };

export default async function NewRecurringPage() {
  const ctx = await pageCtx();
  if (!ctx.admin) redirect("/admin/fix-me/calendar");
  const [areas, items] = await Promise.all([listAreas().catch(() => []), listItems().catch(() => [])]);
  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/recurring" className="fx-back">
        ‹ Recurring jobs
      </Link>
      <h1 className="fx-h1">Add a recurring job</h1>
      <p className="fx-sub">Set it once and the work order appears on its own each time it&apos;s due.</p>
      <ScheduleForm areas={areas} items={items} people={ctx.people} today={ctx.today} />
    </main>
  );
}
