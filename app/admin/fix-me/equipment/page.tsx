import Link from "next/link";
import EquipmentList from "@/components/fix-me/EquipmentList";
import { Empty, EquipmentNav } from "@/components/fix-me/bits";
import { listItems } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can } from "@/lib/maintenance/rules";
import type { Item } from "@/lib/maintenance/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Equipment" };

export default async function EquipmentPage() {
  const ctx = await pageCtx();
  let items: Item[] = [];
  let failed = false;
  try {
    items = await listItems();
  } catch {
    failed = true;
  }
  const edit = can(ctx.role, "items", ctx.email);
  return (
    <main className="fx-page">
      <div className="fx-headrow">
        <div>
          <h1 className="fx-h1">Equipment</h1>
          <p className="fx-sub">Carts, kitchen gear, the shop&apos;s systems: each with its warranty and every repair.</p>
        </div>
        {edit && (
          <div className="fx-btns">
            <Link href="/admin/fix-me/equipment/new" className="fx-btn small">
              Add equipment
            </Link>
            <Link href="/admin/fix-me/equipment/import" className="fx-btn ghost small">
              Import a list
            </Link>
          </div>
        )}
      </div>
      <EquipmentNav at="equipment" />
      {failed && <div className="fx-notice err">Couldn&apos;t load equipment. Check your signal and refresh.</div>}
      {!failed && items.length === 0 ? (
        <Empty title="No equipment yet" action={edit ? { href: "/admin/fix-me/equipment/import", label: "Import from a spreadsheet" } : undefined}>
          Add the cart fleet, kitchen equipment and shop systems, and every repair builds a history you can see here.
        </Empty>
      ) : (
        <EquipmentList items={items} today={ctx.today} />
      )}
    </main>
  );
}
