import { Suspense } from "react";
import Link from "next/link";
import JobList from "@/components/fix-me/JobList";
import { listAreas, listWorkOrders } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import type { Area, WorkOrder } from "@/lib/maintenance/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Jobs" };

export default async function JobsPage() {
  const ctx = await pageCtx();
  let jobs: WorkOrder[] = [];
  let areas: Area[] = [];
  let failed = false;
  try {
    [jobs, areas] = await Promise.all([listWorkOrders(), listAreas()]);
  } catch {
    failed = true;
  }
  return (
    <main className="fx-page wide">
      <div className="fx-headrow">
        <div>
          <h1 className="fx-h1">Jobs</h1>
          <p className="fx-sub">Everything open, and what was fixed in the last 60 days.</p>
        </div>
        <div className="fx-only-wide">
          <Link href="/admin/fix-me/report" className="fx-btn">
            Report a problem
          </Link>
        </div>
      </div>
      {failed && <div className="fx-notice err">Couldn&apos;t load jobs. Check your signal and refresh.</div>}
      <Suspense>
        <JobList jobs={jobs} people={ctx.people} areas={areas} me={ctx.email} today={ctx.today} team={ctx.team} />
      </Suspense>
    </main>
  );
}
