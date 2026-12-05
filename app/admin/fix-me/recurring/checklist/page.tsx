import Link from "next/link";
import { redirect } from "next/navigation";
import ChecklistPicker from "@/components/fix-me/ChecklistPicker";
import { CHECKLIST, nextMonday, suggestArea } from "@/lib/maintenance/checklist";
import { listAreas, listSchedules } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can } from "@/lib/maintenance/rules";

// "Start from a checklist": common upkeep for the clubhouse, kitchen, carts
// and shop, ready to become recurring jobs. For the team and admins.
export const dynamic = "force-dynamic";
export const metadata = { title: "Start from a checklist" };

export default async function ChecklistPage() {
  const ctx = await pageCtx();
  if (!can(ctx.role, "plan", ctx.email)) redirect("/admin/fix-me/calendar");
  const [areas, schedules] = await Promise.all([listAreas().catch(() => []), listSchedules().catch(() => [])]);
  const suggested = Object.fromEntries(CHECKLIST.map((t) => [t.key, suggestArea(t, areas)]));
  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/recurring" className="fx-back">
        ‹ Recurring jobs
      </Link>
      <h1 className="fx-h1">Start from a checklist</h1>
      <p className="fx-sub">Common upkeep for the clubhouse, kitchen, carts and shop. Tick what applies and each becomes a recurring job.</p>
      <p className="fx-hint fx-cl-note">
        A starting point: the equipment&apos;s manuals, the insurer, the fire marshal and the health department set what actually applies. Change any job&apos;s
        schedule afterwards on its page.
      </p>
      <ChecklistPicker
        areas={areas}
        suggested={suggested}
        existing={schedules.map((s) => s.title.trim().toLowerCase())}
        techs={ctx.people.filter((p) => p.role === "tech")}
        defaultStart={nextMonday(ctx.today)}
      />
    </main>
  );
}
