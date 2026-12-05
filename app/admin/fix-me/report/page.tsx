import ReportForm from "@/components/fix-me/ReportForm";
import { listAreas, listItems, listWorkOrders } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can, isActive } from "@/lib/maintenance/rules";
import { shortDate } from "@/lib/maintenance/track";
import type { Area, Item, WorkOrder } from "@/lib/maintenance/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Report a problem" };

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ item?: string; area?: string; due?: string; plan?: string }> }) {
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
  // From the Planner: the team planning a job for a day, rather than reporting one.
  const plan = !!sp.plan && can(ctx.role, "plan", ctx.email);
  const due = sp.due && /^\d{4}-\d{2}-\d{2}$/.test(sp.due) && sp.due >= ctx.today ? sp.due : undefined;
  return (
    <main className="fx-page">
      <h1 className="fx-h1">{plan ? "Plan a job" : "Report a problem"}</h1>
      <p className="fx-sub">
        {plan
          ? `${due ? `For ${shortDate(due)}. ` : ""}It goes on the board and in the Planner. For something that repeats, add a recurring job instead.`
          : "Only the first line is needed. The more you add, the faster it gets fixed."}
      </p>
      {failed && <div className="fx-notice err">Couldn&apos;t load the areas and equipment. You can still send a report.</div>}
      <ReportForm areas={areas} items={items} open={open} today={ctx.today} presetItem={sp.item} presetArea={sp.area} presetDue={due} plan={plan} />
    </main>
  );
}
