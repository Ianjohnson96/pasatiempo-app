import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import ItemForm from "@/components/fix-me/ItemForm";
import { getItem, listAreas, listVendors } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can } from "@/lib/maintenance/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit equipment" };

export default async function EditItemPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, ctx] = await Promise.all([params, pageCtx()]);
  if (!can(ctx.role, "items", ctx.email)) redirect(`/admin/fix-me/equipment/${id}`);
  const [d, areas, vendors] = await Promise.all([getItem(id).catch(() => null), listAreas().catch(() => []), listVendors().catch(() => [])]);
  if (!d) notFound();
  return (
    <main className="fx-page">
      <Link href={`/admin/fix-me/equipment/${id}`} className="fx-back">
        ‹ {d.item.name}
      </Link>
      <h1 className="fx-h1">Edit equipment</h1>
      <ItemForm item={d.item} areas={areas} vendors={vendors} />
    </main>
  );
}
