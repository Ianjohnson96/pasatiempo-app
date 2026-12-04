import ReportForm from "@/components/fix-me/ReportForm";
import { listAreas, listItems, listWorkOrders } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { isActive } from "@/lib/maintenance/rules";
import type { Area, Item, WorkOrder } from "@/lib/maintenance/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Report a problem" };

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ item?: string; area?: string }> }) {
  const sp = await searchParams;
  const ctx = await pageCtx();
  let areas: Area[] = [];
  let items: Item[] = [];
  let open: WorkOrder[] = [];
  let failed = false;
  try {
    const [a, i, w] = await Promise.all([listAreas(), listItems(), listWorkOrders({ closedDays: 0 })]);
    areas = a;
    items = i;
    open = w.filter((x) => isActive(x.status));
  } catch {
    failed = true;
  }
  return (
    <main className="fx-page">
      <h1 className="fx-h1">Report a problem</h1>
      <p className="fx-sub">Start with whatever you&apos;ve got: a photo, a few words, or the equipment.</p>
      {failed && <div className="fx-notice err">Couldn&apos;t load the areas and equipment. You can still send a report.</div>}
      <ReportForm areas={areas} items={items} open={open} people={ctx.people} team={ctx.team} presetItem={sp.item} presetArea={sp.area} />
    </main>
  );
}
