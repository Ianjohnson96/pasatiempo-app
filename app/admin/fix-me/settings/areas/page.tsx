import Link from "next/link";
import AreasEditor from "@/components/fix-me/AreasEditor";
import { areaUse, listAreas, listGroups } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Areas" };

// Settings → Areas (admins): the groups and areas people pick on the report form.
export default async function AreasPage() {
  const ctx = await pageCtx();
  if (!ctx.admin) {
    return (
      <main className="fx-page">
        <Link href="/admin/fix-me/settings" className="fx-back">
          ‹ Settings
        </Link>
        <h1 className="fx-h1">Areas</h1>
        <p className="fx-sub">Only Fix Me admins can change the areas.</p>
      </main>
    );
  }
  const [groups, areas, use] = await Promise.all([listGroups(), listAreas(true), areaUse()]);
  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/settings" className="fx-back">
        ‹ Settings
      </Link>
      <h1 className="fx-h1">Areas</h1>
      <p className="fx-sub">
        Where things are, as people pick them on the report form: groups like Hollins House, and the areas in each. An area that has been used can be
        hidden, which keeps its old jobs; one that never has can be deleted.
      </p>
      <AreasEditor groups={groups} areas={areas} use={use} />
    </main>
  );
}
