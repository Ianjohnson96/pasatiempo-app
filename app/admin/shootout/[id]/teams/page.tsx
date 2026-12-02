import { notFound } from "next/navigation";
import { requireApp } from "@/lib/hub/access";
import { getShootout, getTeams } from "@/lib/shootout/data";
import { AdminBar, ShootoutHead } from "@/components/shootout/admin/AdminChrome";
import TeamsEditor from "@/components/shootout/admin/TeamsEditor";

// The draw: each team in its place in its flight, with the players' email
// addresses for the result updates. Shootout admins only.
export const dynamic = "force-dynamic";

export default async function ShootoutTeamsPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireApp("shootout", ["admin"]);
  const { id } = await params;
  const s = await getShootout(id);
  if (!s) notFound();
  const teams = await getTeams(s.id);
  return (
    <>
      <AdminBar email={me.email} />
      <ShootoutHead s={s} active="teams" isAdmin />
      <div className="container">
        <TeamsEditor shootout={s} teams={teams} />
      </div>
    </>
  );
}
