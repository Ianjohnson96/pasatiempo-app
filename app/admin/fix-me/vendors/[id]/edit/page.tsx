import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import VendorForm from "@/components/fix-me/VendorForm";
import { getVendor } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can } from "@/lib/maintenance/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit vendor" };

export default async function EditVendorPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, ctx] = await Promise.all([params, pageCtx()]);
  if (!can(ctx.role, "items", ctx.email)) redirect(`/admin/fix-me/vendors/${id}`);
  const d = await getVendor(id).catch(() => null);
  if (!d) notFound();
  return (
    <main className="fx-page">
      <Link href={`/admin/fix-me/vendors/${id}`} className="fx-back">
        ‹ {d.vendor.name}
      </Link>
      <h1 className="fx-h1">Edit vendor</h1>
      <VendorForm vendor={d.vendor} />
    </main>
  );
}
