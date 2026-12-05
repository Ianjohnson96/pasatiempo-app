"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { archiveItem, saveItem } from "@/lib/maintenance/actions";
import { CATEGORIES, CATEGORY_LABEL, DEPARTMENT_LABEL, DEPARTMENTS, type Area, type Item, type Vendor } from "@/lib/maintenance/types";

// Add or edit a piece of equipment. Only the name is required; the rest
// (warranty, vendor) is what makes the history useful later.

export default function ItemForm({ item, areas, vendors }: { item?: Item; areas: Area[]; vendors: Vendor[] }) {
  const router = useRouter();
  // The vendor comes from the directory; "new" adds one from here. An item
  // from before the directory with a typed-in vendor starts on "new", filled in.
  const legacy = !item?.vendorId && item?.vendorName ? item : null;
  const [vendorPick, setVendorPick] = useState(item?.vendorId ?? (legacy ? "new" : ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(fd: FormData) {
    setBusy(true);
    setError(null);
    if (item) fd.set("id", item.id);
    const r = await saveItem(fd);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push(`/admin/fix-me/equipment/${r.value.id}`);
    router.refresh();
  }

  async function remove() {
    if (!item || !confirm(`Remove ${item.name}? Its repair history stays on the old jobs.`)) return;
    setBusy(true);
    const r = await archiveItem(item.id);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push("/admin/fix-me/equipment");
    router.refresh();
  }

  return (
    <form action={submit}>
      <div className="fx-card">
        <h2 className="fx-card-title">What it is</h2>
        <label className="fx-field">
          <span className="fx-label">Name</span>
          <input type="text" name="name" defaultValue={item?.name} placeholder="Ice machine, Cart 42, Range ball dispenser" required maxLength={120} />
        </label>
        <div className="fx-row2">
          <label className="fx-field">
            <span className="fx-label">Type</span>
            <select name="category" defaultValue={item?.category ?? "equipment"}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="fx-field">
            <span className="fx-label">Where it lives</span>
            <select name="areaId" defaultValue={item?.areaId ?? ""}>
              <option value="">No area</option>
              {DEPARTMENTS.map((d) => (
                <optgroup key={d} label={DEPARTMENT_LABEL[d]}>
                  {areas
                    .filter((a) => a.department === d)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>
        <div className="fx-row2">
          <label className="fx-field">
            <span className="fx-label">
              Number or tag <span className="opt">e.g. cart number</span>
            </span>
            <input type="text" name="tag" defaultValue={item?.tag ?? ""} maxLength={40} />
          </label>
          <label className="fx-field">
            <span className="fx-label">Serial number</span>
            <input type="text" name="serial" defaultValue={item?.serial ?? ""} maxLength={80} />
          </label>
        </div>
        <div className="fx-row2">
          <label className="fx-field">
            <span className="fx-label">Make</span>
            <input type="text" name="make" defaultValue={item?.make ?? ""} maxLength={80} placeholder="Club Car, Hoshizaki" />
          </label>
          <label className="fx-field">
            <span className="fx-label">Model</span>
            <input type="text" name="model" defaultValue={item?.model ?? ""} maxLength={80} />
          </label>
        </div>
      </div>

      <div className="fx-card">
        <h2 className="fx-card-title">Warranty</h2>
        <div className="fx-row2">
          <label className="fx-field">
            <span className="fx-label">Bought on</span>
            <input type="date" name="purchasedOn" defaultValue={item?.purchasedOn ?? ""} />
          </label>
          <label className="fx-field">
            <span className="fx-label">Warranty ends</span>
            <input type="date" name="warrantyEndsOn" defaultValue={item?.warrantyEndsOn ?? ""} />
          </label>
        </div>
        <label className="fx-field">
          <span className="fx-label">
            Warranty notes <span className="opt">what&apos;s covered, claim number</span>
          </span>
          <input type="text" name="warrantyNotes" defaultValue={item?.warrantyNotes ?? ""} maxLength={500} />
        </label>
      </div>

      <div className="fx-card">
        <h2 className="fx-card-title">Who services it</h2>
        <label className="fx-field">
          <span className="fx-label">Vendor</span>
          <select name="vendorId" value={vendorPick} onChange={(e) => setVendorPick(e.target.value)}>
            <option value="">No vendor</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.trade ? `${v.name} (${v.trade})` : v.name}
              </option>
            ))}
            <option value="new">Add a new vendor…</option>
          </select>
          <span className="fx-hint">Their number shows on this equipment and on every job for it.</span>
        </label>
        {vendorPick === "new" && (
          <div className="fx-newvendor">
            <label className="fx-field">
              <span className="fx-label">New vendor&apos;s company</span>
              <input type="text" name="newVendorName" defaultValue={legacy?.vendorName ?? ""} maxLength={120} required autoFocus={!legacy} />
            </label>
            <div className="fx-row2">
              <label className="fx-field">
                <span className="fx-label">Phone</span>
                <input type="tel" name="newVendorPhone" defaultValue={legacy?.vendorPhone ?? ""} maxLength={40} />
              </label>
              <label className="fx-field">
                <span className="fx-label">Email</span>
                <input type="email" name="newVendorEmail" defaultValue={legacy?.vendorEmail ?? ""} maxLength={120} />
              </label>
            </div>
            <span className="fx-hint">They&apos;ll join the vendor list, where you can add more about them.</span>
          </div>
        )}
        <label className="fx-field">
          <span className="fx-label">Notes</span>
          <textarea name="notes" defaultValue={item?.notes ?? ""} rows={3} placeholder="Filter size, reset procedure, quirks" />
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
            {busy ? "Saving…" : item ? "Save changes" : "Add equipment"}
          </button>
          {item && (
            <button type="button" className="fx-btn danger" onClick={remove} disabled={busy}>
              Remove
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
