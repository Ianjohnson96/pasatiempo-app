import type { Bucket } from "@/lib/maintenance/reports";

// Reported and fixed, side by side per day / week / month. Two series, so a
// legend always; values live in the hover/focus tip and the table under it,
// never on every bar. Colours pass the palette checks (dataviz validator):
// reported #c08a3e (sand), fixed #5a7a1e (palm). Server-rendered: the tip is
// CSS on hover and keyboard focus.

function niceMax(n: number): number {
  if (n <= 4) return 4;
  const step = n <= 10 ? 2 : n <= 25 ? 5 : n <= 50 ? 10 : 25;
  return Math.ceil(n / step) * step;
}

export default function ReportChart({ buckets }: { buckets: Bucket[] }) {
  const top = niceMax(Math.max(0, ...buckets.map((b) => Math.max(b.reported, b.fixed))));
  const pct = (n: number) => `${(n / top) * 100}%`;
  const many = buckets.length > 8;
  return (
    <figure className="fx-chart">
      <figcaption className="fx-chart-legend">
        <span>
          <i className="sw rep" aria-hidden /> Reported
        </span>
        <span>
          <i className="sw fix" aria-hidden /> Fixed
        </span>
      </figcaption>
      <div className="fx-chart-plot">
        <div className="fx-chart-grid" aria-hidden>
          <span style={{ bottom: "100%" }}>{top}</span>
          <span style={{ bottom: "50%" }}>{top / 2}</span>
          <span style={{ bottom: 0 }}>0</span>
        </div>
        <div className="fx-chart-cols">
          {buckets.map((b, i) => (
            <div key={b.start} className="fx-chart-col" tabIndex={0} role="img" aria-label={`${b.long}: ${b.reported} reported, ${b.fixed} fixed`}>
              <div className="bars" aria-hidden>
                <span className="bar rep" style={{ height: pct(b.reported) }} />
                <span className="bar fix" style={{ height: pct(b.fixed) }} />
              </div>
              <span className={`lbl${many && i % 2 && i !== buckets.length - 1 ? " skip" : ""}`} aria-hidden>
                {b.label}
              </span>
              <span className="tip" aria-hidden>
                <b>{b.long}</b>
                {b.reported} reported, {b.fixed} fixed
              </span>
            </div>
          ))}
        </div>
      </div>
      <details className="fx-chart-table">
        <summary>Show as a table</summary>
        <table className="fx-rtable">
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col" className="n">
                Reported
              </th>
              <th scope="col" className="n">
                Fixed
              </th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((b) => (
              <tr key={b.start}>
                <th scope="row">{b.long}</th>
                <td className="n">{b.reported}</td>
                <td className="n">{b.fixed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
