import Link from "next/link";
import { redirect } from "next/navigation";
import VendorForm from "@/components/fix-me/VendorForm";
import { pageCtx } from "@/lib/maintenance/page";
import { can } from "@/lib/maintenance/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add vendor" };

export default async function NewVendorPage() {
  const ctx = await pageCtx();
  if (!can(ctx.role, "items", ctx.email)) redirect("/admin/fix-me/vendors");
  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/vendors" className="fx-back">
        ‹ Vendors
      </Link>
      <h1 className="fx-h1">Add vendor</h1>
      <p className="fx-sub">Only the company is needed. Add the phone and it&apos;s one tap from every job on their equipment.</p>
      <VendorForm />
    </main>
  );
}
