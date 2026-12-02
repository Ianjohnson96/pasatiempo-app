import Link from "next/link";
import { isAppAdmin, requireApp } from "@/lib/hub/access";
import { teamLong } from "@/lib/shootout/bracket";
import { listShootouts, summaries, type ShootoutSummary } from "@/lib/shootout/data";
import { SEASON_LABEL } from "@/lib/shootout/types";
import { AdminBar } from "@/components/shootout/admin/AdminChrome";
import NewShootout from "@/components/shootout/admin/NewShootout";

// Every Shootout, current first. Admins start a new one here.
export const dynamic = "force-dynamic";

export default async function ShootoutIndex() {
  const me = await requireApp("shootout");
  const admin = isAppAdmin(me, "shootout");
  let list: ShootoutSummary[] = [];
  let failed = false;
  try {
    list = await summaries(await listShootouts());
  } catch {
    failed = true;
  }
  list.sort((a, b) => Number(b.shootout.featured) - Number(a.shootout.featured));

  return (
    <>
      <AdminBar email={me.email} />
      <div className="sho-admin-head" style={{ paddingBottom: 26 }}>
        <div className="sho-admin-head-inner">
          <h1>Men’s Club Shootouts</h1>
          <div className="meta">Record results from the scorecards here. The bracket and the public page update as soon as you save.</div>
        </div>
      </div>
      <div className="container">
        {failed && (
          <div className="notice err">
            Couldn&apos;t reach the Shootout database. If this is new, run supabase/migration-shootout.sql and add <code>shootout</code> to the exposed schemas.
          </div>
        )}
        <div className="sho-cards">
          {list.map(({ shootout: s, teams, decided, total, champion }) => (
            <article key={s.id} className="sho-card">
              <div className={`sho-card-top${s.season === "summer" ? " summer" : ""}`}>
                <div className="s">
                  {SEASON_LABEL[s.season]} {s.seasonLabel}
                </div>
                <div className="n">
                  <Link href={`/admin/shootout/${s.id}`}>{s.name}</Link>
                </div>
              </div>
              <div className="sho-card-body">
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <span className={`sho-tag light${s.published ? " live" : ""}`}>{s.published ? "Published" : "Not published"}</span>
                  {s.featured && <span className="sho-tag light cur">Shown at /shootout</span>}
                </div>
                <div>
                  {teams} teams in {s.flightNames.length} {s.flightNames.length === 1 ? "flight" : "flights"}. {decided} of {total} matches decided.
                </div>
                {champion && <div className="champ">Champions: {teamLong(champion)}</div>}
              </div>
            </article>
          ))}
          {!list.length && !failed && <div className="sho-panel">No Shootouts yet.{admin ? " Start one below." : ""}</div>}
        </div>

        {admin && (
          <div className="sho-panel" style={{ marginTop: 28 }}>
            <h2>Start a new Shootout</h2>
            <p className="lead">
              Copies the format, flight names, round names and rules from an earlier one — you then add the teams and the round dates.
            </p>
            <NewShootout options={list.map(({ shootout: s }) => ({ id: s.id, label: `${SEASON_LABEL[s.season]} ${s.seasonLabel}` }))} />
          </div>
        )}
      </div>
    </>
  );
}
