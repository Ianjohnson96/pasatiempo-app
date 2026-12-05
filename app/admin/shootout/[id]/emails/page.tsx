import { notFound } from "next/navigation";
import { AdminBar, ShootoutHead } from "@/components/shootout/admin/AdminChrome";
import EmailsEditor from "@/components/shootout/admin/EmailsEditor";
import { requireApp } from "@/lib/hub/access";
import { mailProvider } from "@/lib/mail";
import { buildBracket } from "@/lib/shootout/bracket";
import { getNotify, getResults, getShootout, getTeams } from "@/lib/shootout/data";
import { matchesToPlay } from "@/lib/shootout/email";
import { clubToday } from "@/lib/shootout/format";

// Shootout → Emails (admins): which emails go to the players listed on each
// team, copies to the shop, and the words of each email.
export const dynamic = "force-dynamic";

export default async function ShootoutEmailsPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireApp("shootout", ["admin"]);
  const { id } = await params;
  const s = await getShootout(id);
  if (!s) notFound();
  const [teams, results, notify] = await Promise.all([getTeams(s.id), getResults(s.id), getNotify(s.id)]);
  const b = buildBracket(teams, results, s);
  const toPlay = matchesToPlay(s, b, clubToday());
  const withEmail = teams.filter((t) => t.players.some((p) => p.email)).length;
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://app.pasatiempo.com").replace(/\/$/, "");
  return (
    <>
      <AdminBar email={me.email} />
      <ShootoutHead s={s} active="emails" isAdmin />
      <div className="container" style={{ maxWidth: 1180 }}>
        <EmailsEditor
          shootoutId={s.id}
          saved={notify}
          bracketUrl={s.featured ? `${site}/shootout` : `${site}/shootout/${s.slug}`}
          mailOn={!!mailProvider()}
          me={me.email}
          teamCount={teams.length}
          withEmail={withEmail}
          toPlay={toPlay.length}
          roundName={toPlay[0] ? s.rounds[toPlay[0].round - 1]?.name || `Round ${toPlay[0].round}` : null}
        />
      </div>
    </>
  );
}
