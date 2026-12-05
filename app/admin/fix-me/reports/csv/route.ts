import { listReportJobs } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { isPeriod, periodRange, reportCsv } from "@/lib/maintenance/reports";
import { can, nameOf } from "@/lib/maintenance/rules";

// Reports → "Download the jobs": the period's jobs as a spreadsheet (CSV),
// for the team and admins. Same sign-in and role check as the page.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await pageCtx();
  if (!can(ctx.role, "plan", ctx.email)) return new Response("Not allowed", { status: 403 });
  const p = new URL(req.url).searchParams.get("period");
  const range = periodRange(isPeriod(p) ? p : "30d", ctx.today);
  const jobs = await listReportJobs(range.from);
  const csv = reportCsv(jobs, range, (e) => nameOf(e, ctx.people));
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fix-me-jobs-${range.from}-to-${range.to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
