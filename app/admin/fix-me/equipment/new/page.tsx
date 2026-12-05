import Link from "next/link";
import { redirect } from "next/navigation";
import ItemForm from "@/components/fix-me/ItemForm";
import { listAreas, listVendors } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can } from "@/lib/maintenance/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add equipment" };

export default async function NewItemPage() {
  const ctx = await pageCtx();
  if (!can(ctx.role, "items", ctx.email)) redirect("/admin/fix-me/equipment");
  const [areas, vendors] = await Promise.all([listAreas().catch(() => []), listVendors().catch(() => [])]);
  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/equipment" className="fx-back">
        ‹ Equipment
      </Link>
      <h1 className="fx-h1">Add equipment</h1>
      <p className="fx-sub">Only the name is needed. The warranty and vendor make the history worth having.</p>
      <ItemForm areas={areas} vendors={vendors} />
    </main>
  );
}
