import { notFound } from "next/navigation";
import { requireApp } from "@/lib/hub/access";
import { getShootout, getTeams } from "@/lib/shootout/data";
import { AdminBar, ShootoutHead } from "@/components/shootout/admin/AdminChrome";
import SettingsForm from "@/components/shootout/admin/SettingsForm";

// Everything about one Shootout that isn't the draw or a result: its name,
// format, flights, round dates, rules and whether the public can see it.
export const dynamic = "force-dynamic";

export default async function ShootoutSettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireApp("shootout", ["admin"]);
  const { id } = await params;
  const s = await getShootout(id);
  if (!s) notFound();
  const teams = await getTeams(s.id);
  return (
    <>
      <AdminBar email={me.email} />
      <ShootoutHead s={s} active="settings" isAdmin />
      <div className="container" style={{ maxWidth: 980 }}>
        <SettingsForm shootout={s} teamCount={teams.length} />
      </div>
    </>
  );
}
