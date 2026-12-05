import Link from "next/link";
import { Empty, EquipmentNav } from "@/components/fix-me/bits";
import VendorList from "@/components/fix-me/VendorList";
import { listVendors } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can } from "@/lib/maintenance/rules";
import type { Vendor } from "@/lib/maintenance/types";

// The vendor directory: the contractors the club calls, what they look after,
// and the jobs they're out on. Everyone can look a number up; the team and
// admins keep it.
export const dynamic = "force-dynamic";
export const metadata = { title: "Vendors" };

export default async function VendorsPage() {
  const ctx = await pageCtx();
  let vendors: Vendor[] = [];
  let failed = false;
  try {
    vendors = await listVendors();
  } catch {
    failed = true;
  }
  const edit = can(ctx.role, "items", ctx.email);
  return (
    <main className="fx-page">
      <div className="fx-headrow">
        <div>
          <h1 className="fx-h1">Vendors</h1>
          <p className="fx-sub">Who to call, and what each of them looks after.</p>
        </div>
        {edit && (
          <div className="fx-btns">
            <Link href="/admin/fix-me/vendors/new" className="fx-btn small">
              Add vendor
            </Link>
          </div>
        )}
      </div>
      <EquipmentNav at="vendors" />
      {failed && <div className="fx-notice err">Couldn&apos;t load vendors. Check your signal and refresh.</div>}
      {!failed && vendors.length === 0 ? (
        <Empty title="No vendors yet" action={edit ? { href: "/admin/fix-me/vendors/new", label: "Add the first one" } : undefined}>
          Add the HVAC company, the refrigeration tech, the cart dealer: then link them to the equipment they service, and the number is one tap away on every
          job.
        </Empty>
      ) : (
        <VendorList vendors={vendors} />
      )}
    </main>
  );
}
