import Link from "next/link";
import { redirect } from "next/navigation";
import ScheduleForm from "@/components/fix-me/ScheduleForm";
import { listAreas, listItems } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can } from "@/lib/maintenance/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add recurring job" };

export default async function NewRecurringPage() {
  const ctx = await pageCtx();
  if (!can(ctx.role, "plan", ctx.email)) redirect("/admin/fix-me/calendar");
  const [areas, items] = await Promise.all([listAreas().catch(() => []), listItems().catch(() => [])]);
  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/recurring" className="fx-back">
        ‹ Recurring jobs
      </Link>
      <h1 className="fx-h1">Add a recurring job</h1>
      <p className="fx-sub">Set it once and the job appears on the board by itself each time it&apos;s due.</p>
      <ScheduleForm areas={areas} items={items} techs={ctx.people.filter((p) => p.role === "tech")} today={ctx.today} />
    </main>
  );
}
