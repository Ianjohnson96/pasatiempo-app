"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { archiveVendor, saveVendor } from "@/lib/maintenance/actions";
import type { Vendor } from "@/lib/maintenance/types";

// Add or edit a vendor in the directory. Only the name is needed; the phone
// is what makes it worth having at 6am when the walk-in is warm.

export default function VendorForm({ vendor }: { vendor?: Vendor }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(fd: FormData) {
    setBusy(true);
    setError(null);
    if (vendor) fd.set("id", vendor.id);
    const r = await saveVendor(fd);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push(`/admin/fix-me/vendors/${r.value.id}`);
    router.refresh();
  }

  async function remove() {
    if (!vendor || !confirm(`Remove ${vendor.name} from the directory? Past jobs still show they did the work.`)) return;
    setBusy(true);
    const r = await archiveVendor(vendor.id);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push("/admin/fix-me/vendors");
    router.refresh();
  }

  return (
    <form action={submit}>
      <div className="fx-card">
        <h2 className="fx-card-title">Who they are</h2>
        <label className="fx-field">
          <span className="fx-label">Company</span>
          <input type="text" name="name" defaultValue={vendor?.name} placeholder="Coastal Refrigeration" required maxLength={120} />
        </label>
        <label className="fx-field">
          <span className="fx-label">
            What they do <span className="opt">HVAC, kitchen equipment, pool, carts</span>
          </span>
          <input type="text" name="trade" defaultValue={vendor?.trade ?? ""} maxLength={80} list="fx-trades" />
          <datalist id="fx-trades">
            {[
              "HVAC",
              "Kitchen equipment",
              "Refrigeration",
              "Plumbing",
              "Electrical",
              "Pool and spa",
              "Golf carts",
              "Irrigation",
              "Fire and safety",
              "Pest control",
              "IT and POS",
              "Locks and doors",
              "Roofing",
              "Janitorial",
            ].map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </label>
        <label className="fx-field">
          <span className="fx-label">
            Who to ask for <span className="opt">optional</span>
          </span>
          <input type="text" name="contactName" defaultValue={vendor?.contactName ?? ""} maxLength={120} autoComplete="off" />
        </label>
      </div>

      <div className="fx-card">
        <h2 className="fx-card-title">How to reach them</h2>
        <div className="fx-row2">
          <label className="fx-field">
            <span className="fx-label">Phone</span>
            <input type="tel" name="phone" defaultValue={vendor?.phone ?? ""} maxLength={40} autoComplete="off" />
          </label>
          <label className="fx-field">
            <span className="fx-label">Email</span>
            <input type="email" name="email" defaultValue={vendor?.email ?? ""} maxLength={120} autoComplete="off" />
          </label>
        </div>
        <div className="fx-row2">
          <label className="fx-field">
            <span className="fx-label">
              Website <span className="opt">optional</span>
            </span>
            <input type="text" name="website" defaultValue={vendor?.website ?? ""} maxLength={200} inputMode="url" placeholder="coastalrefrigeration.com" />
          </label>
          <label className="fx-field">
            <span className="fx-label">
              Our account number <span className="opt">optional</span>
            </span>
            <input type="text" name="accountNo" defaultValue={vendor?.accountNo ?? ""} maxLength={80} autoComplete="off" />
          </label>
        </div>
        <label className="fx-field">
          <span className="fx-label">Notes</span>
          <textarea name="notes" defaultValue={vendor?.notes ?? ""} rows={3} placeholder="After-hours number, service contract, who's quickest" />
        </label>
      </div>

      {error && (
        <div className="fx-notice err" role="alert" style={{ marginTop: 12 }}>
          {error}
        </div>
      )}
      <div className="fx-actionbar">
        <div className="fx-btns">
          <button type="submit" className="fx-btn" style={{ flex: 1 }} disabled={busy}>
            {busy ? "Saving…" : vendor ? "Save changes" : "Add vendor"}
          </button>
          {vendor && (
            <button type="button" className="fx-btn danger" onClick={remove} disabled={busy}>
              Remove
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
