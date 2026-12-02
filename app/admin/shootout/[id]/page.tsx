import { notFound } from "next/navigation";
import { isAppAdmin, requireApp } from "@/lib/hub/access";
import { buildBracket, progress } from "@/lib/shootout/bracket";
import { getResults, getShootout, getTeams, publicTeams } from "@/lib/shootout/data";
import { clubToday } from "@/lib/shootout/format";
import { AdminBar, ShootoutHead } from "@/components/shootout/admin/AdminChrome";
import AdminBracket from "@/components/shootout/admin/AdminBracket";

// The shop's main screen: the bracket, with every playable match a button.
// Pick the winner from the scorecard and the bracket — and the public page —
// move on at once.
export const dynamic = "force-dynamic";

export default async function ShootoutBracketPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireApp("shootout");
  const { id } = await params;
  const s = await getShootout(id);
  if (!s) notFound();
  const [teams, results] = await Promise.all([getTeams(s.id), getResults(s.id)]);
  const p = progress(buildBracket(teams, results, s));
  return (
    <>
      <AdminBar email={me.email} />
      <ShootoutHead s={s} active="bracket" isAdmin={isAppAdmin(me, "shootout")}>
        <span>
          · {teams.length} teams · {p.decided} of {p.total} matches decided
        </span>
      </ShootoutHead>
      <div className="container">
        <AdminBracket
          shootout={s}
          // The bracket screen doesn't need addresses; they stay on the server.
          teams={publicTeams(teams)}
          results={results}
          today={clubToday()}
          isAdmin={isAppAdmin(me, "shootout")}
        />
      </div>
    </>
  );
}
