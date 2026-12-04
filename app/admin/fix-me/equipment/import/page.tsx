import Link from "next/link";
import { redirect } from "next/navigation";
import ImportEquipment from "@/components/fix-me/ImportEquipment";
import { listAreas } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can } from "@/lib/maintenance/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Import equipment" };

export default async function ImportPage() {
  const ctx = await pageCtx();
  if (!can(ctx.role, "items", ctx.email)) redirect("/admin/fix-me/equipment");
  const areas = await listAreas().catch(() => []);
  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/equipment" className="fx-back">
        ‹ Equipment
      </Link>
      <h1 className="fx-h1">Import a list</h1>
      <p className="fx-sub">Add the whole cart fleet or the kitchen line in one go. Nothing is saved until you check it.</p>
      <ImportEquipment areas={areas} />
    </main>
  );
}
