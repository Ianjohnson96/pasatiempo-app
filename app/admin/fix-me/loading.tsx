// Shown the instant a tab or a job is tapped, while the server gathers the
// page. Without it the old screen sat frozen until the new one was ready,
// which read as the app lagging. Same shape as a page: the heading with its
// hairline, then a few ticket rows.
export default function FixMeLoading() {
  return (
    <main className="fx-page wide fx-loading" aria-busy="true" aria-label="Loading">
      <div className="fx-loading-band">
        <span className="fx-skel" style={{ width: 220, height: 34 }} />
        <span className="fx-skel" style={{ width: "min(420px, 80%)", height: 16, marginTop: 12 }} />
      </div>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="fx-loading-row">
          <span className="fx-skel plate" />
          <span className="fx-loading-lines">
            <span className="fx-skel" style={{ width: `${70 - i * 7}%`, height: 17 }} />
            <span className="fx-skel" style={{ width: "40%", height: 13, marginTop: 8 }} />
          </span>
        </div>
      ))}
    </main>
  );
}
