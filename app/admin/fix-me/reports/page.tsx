import Link from "next/link";
import { redirect } from "next/navigation";
import { JobRow } from "@/components/fix-me/bits";
import Icon from "@/components/fix-me/Icon";
import ReportChart from "@/components/fix-me/ReportChart";
import { listReportJobs } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { buildReport, daysOpen, duration, isPeriod, PERIODS, periodRange, type Report, type Row } from "@/lib/maintenance/reports";
import { can, nameOf } from "@/lib/maintenance/rules";
import { PRIORITY_LABEL, type WorkOrder } from "@/lib/maintenance/types";

// Reports: how the maintenance team is doing over a period. The scorecard
// first (reported, fixed, open, how long things take, on time), then the
// weeks, then where the work comes from. For the team and admins.
export const dynamic = "force-dynamic";
export const metadata = { title: "Reports" };

const B = "/admin/fix-me";

function Table({ title, rows, linkOf, empty, note }: { title: string; rows: Row[]; linkOf?: (r: Row) => string | null; empty: string; note?: string }) {
  const top = Math.max(1, ...rows.map((r) => r.reported + r.open));
  return (
    <section className="fx-rsec">
      <h2 className="fx-h2">
        {title} <span className="count">{rows.length}</span>
      </h2>
      {note && <p className="fx-hint">{note}</p>}
      {rows.length ? (
        <table className="fx-rtable">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col" className="n">
                Jobs
              </th>
              <th scope="col" className="n">
                Fixed
              </th>
              <th scope="col" className="n">
                Open
              </th>
              <th scope="col" className="n wide-only">
                Typical fix
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const href = linkOf?.(r) ?? null;
              return (
                <tr key={r.key}>
                  <th scope="row">
                    <span className="fx-rname">
                      {href ? (
                        <Link href={href} className="fx-link">
                          {r.name}
                        </Link>
                      ) : (
                        r.name
                      )}
                      <span className="fx-rbar" style={{ width: `${((r.reported + r.open) / top) * 100}%` }} aria-hidden />
                    </span>
                  </th>
                  <td className="n">{r.reported}</td>
                  <td className="n">{r.fixed}</td>
                  <td className="n">{r.open || "—"}</td>
                  <td className="n wide-only">{duration(r.fixHours)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div className="fx-empty">{empty}</div>
      )}
    </section>
  );
}

function Scorecard({ r }: { r: Report }) {
  const cell = (k: string, v: React.ReactNode, sub?: React.ReactNode, tone?: string) => (
    <div className={`c${tone ? ` ${tone}` : ""}`}>
      <span className="k">{k}</span>
      <span className="v">{v}</span>
      <span className="s">{sub ?? " "}</span>
    </div>
  );
  return (
    <section className="fx-scorecard" aria-label="At a glance">
      {cell("Reported", r.reported, r.recurring ? `+${r.recurring} recurring` : "by staff")}
      {cell("Fixed", r.fixed)}
      {cell("Open now", r.openNow, r.lateNow ? `${r.lateNow} late` : "none late", r.lateNow ? "late" : undefined)}
      {cell("Typical fix", duration(r.fixHours), "report to fixed")}
      {cell("Typical start", duration(r.startHours), "report to started")}
      {cell("On time", r.onTimePct == null ? "—" : `${r.onTimePct}%`, r.onTimeOf ? `of ${r.onTimeOf} with a date` : "no dates given")}
    </section>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const [sp, ctx] = await Promise.all([searchParams, pageCtx()]);
  if (!can(ctx.role, "plan", ctx.email)) redirect(B);
  const period = isPeriod(sp.period) ? sp.period : "30d";
  const range = periodRange(period, ctx.today);
  let jobs: WorkOrder[] = [];
  let failed = false;
  try {
    jobs = await listReportJobs(range.from);
  } catch {
    failed = true;
  }
  const r = buildReport(jobs, range, ctx.today);
  const sentence = `${range.phrase}: ${r.reported} reported, ${r.fixed} fixed. ${r.openNow} open now${r.lateNow ? `, ${r.lateNow} late` : ""}.`;

  return (
    <main className="fx-page wide">
      <div className="fx-headrow">
        <div>
          <h1 className="fx-h1">Reports</h1>
          <p className="fx-sub">{sentence}</p>
        </div>
        <div className="fx-btns">
          <a href={`${B}/reports/csv?period=${period}`} className="fx-btn ghost small" download>
            <Icon name="download" /> Download the jobs
          </a>
        </div>
      </div>

      <nav className="fx-periods" aria-label="Period">
        {PERIODS.map((p) => (
          <Link key={p.key} href={`${B}/reports?period=${p.key}`} aria-current={p.key === period ? "page" : undefined} scroll={false}>
            {p.label}
          </Link>
        ))}
      </nav>

      {failed && <div className="fx-notice err">Couldn&apos;t load the jobs for this report. Check your signal and refresh.</div>}

      <Scorecard r={r} />

      <section className="fx-rsec">
        <h2 className="fx-h2">Reported and fixed</h2>
        <ReportChart buckets={r.buckets} />
      </section>

      <div className="fx-rgrid">
        <Table
          title="By area"
          rows={r.byArea}
          empty="No jobs in this period."
          note="Jobs made in the period (reported or recurring), fixed in it, and open now."
        />
        <Table
          title="Equipment with the most jobs"
          rows={r.byItem}
          linkOf={(x) => `${B}/equipment/${x.key}`}
          empty="No jobs on equipment in this period."
          note="A piece of equipment near the top every month may be worth replacing."
        />
        <Table title="Vendors" rows={r.byVendor} linkOf={(x) => `${B}/vendors/${x.key}`} empty="No vendors called out in this period." />
        <section className="fx-rsec">
          <h2 className="fx-h2">By urgency</h2>
          <table className="fx-rtable">
            <thead>
              <tr>
                <th scope="col">Urgency</th>
                <th scope="col" className="n">
                  Jobs
                </th>
                <th scope="col" className="n">
                  Open
                </th>
                <th scope="col" className="n">
                  Typical fix
                </th>
              </tr>
            </thead>
            <tbody>
              {r.byPriority.map((p) => (
                <tr key={p.priority}>
                  <th scope="row">
                    <span className={`fx-rprio ${p.priority}`}>{PRIORITY_LABEL[p.priority]}</span>
                  </th>
                  <td className="n">{p.reported}</td>
                  <td className="n">{p.open || "—"}</td>
                  <td className="n">{duration(p.fixHours)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="fx-rsec">
          <h2 className="fx-h2">
            Who fixed them <span className="count">{r.byTech.length}</span>
          </h2>
          {r.byTech.length ? (
            <table className="fx-rtable">
              <tbody>
                {r.byTech.map((t) => (
                  <tr key={t.email}>
                    <th scope="row">{nameOf(t.email, ctx.people)}</th>
                    <td className="n">
                      {t.fixed} {t.fixed === 1 ? "job" : "jobs"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="fx-empty">Nothing fixed in this period yet.</div>
          )}
        </section>
        <section className="fx-rsec">
          <h2 className="fx-h2">
            Waiting longest <span className="count">{r.oldestOpen.length}</span>
          </h2>
          {r.oldestOpen.length ? (
            <div className="fx-list">
              {r.oldestOpen.map((w) => (
                <div key={w.id} className="fx-rold">
                  <JobRow wo={w} people={ctx.people} today={ctx.today} />
                  <span className="fx-rdays">{daysOpen(w, ctx.today)} days</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="fx-empty">Nothing open. Every job is done.</div>
          )}
        </section>
      </div>
    </main>
  );
}
