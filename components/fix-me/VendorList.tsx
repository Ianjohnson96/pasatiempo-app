"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Vendor } from "@/lib/maintenance/types";
import { monogram } from "./bits";
import SearchBox from "./SearchBox";

// The vendor directory: who to call, A to Z, grouped by what they do. Search
// finds "ice" in a trade, a name, a contact or a note.

export default function VendorList({ vendors }: { vendors: Vendor[] }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return vendors;
    return vendors.filter((v) => [v.name, v.trade, v.contactName, v.phone, v.email, v.notes].some((x) => x?.toLowerCase().includes(s)));
  }, [vendors, q]);
  // Grouped by trade once the list is long enough for it to help; a short list stays one list.
  const grouped = vendors.length > 8;
  const groups = useMemo(() => {
    if (!grouped) return [["All vendors", shown]] as [string, Vendor[]][];
    const m = new Map<string, Vendor[]>();
    for (const v of shown) {
      const k = v.trade?.trim() || "Other";
      m.set(k, [...(m.get(k) ?? []), v]);
    }
    return [...m.entries()].sort((a, b) => (a[0] === "Other" ? 1 : b[0] === "Other" ? -1 : a[0].localeCompare(b[0])));
  }, [shown, grouped]);

  return (
    <>
      {vendors.length > 6 && (
        <div className="fx-search">
          <SearchBox value={q} onChange={setQ} placeholder="Search vendors" label="Search vendors" />
        </div>
      )}
      {shown.length === 0 && (
        <div className="fx-empty">
          <strong>Nothing matches</strong>
          Try what they do (&ldquo;HVAC&rdquo;) or part of the company name.
        </div>
      )}
      {groups.map(([trade, list]) => (
        <section key={trade}>
          {grouped && (
            <h2 className="fx-h2">
              {trade} <span className="count">{list.length}</span>
            </h2>
          )}
          <div className="fx-list">
            {list.map((v) => (
              <Link key={v.id} href={`/admin/fix-me/vendors/${v.id}`} className="fx-row fx-item-row">
                <span className="fx-item-ico fx-vendor-mono" aria-hidden>
                  {monogram(v.name)}
                </span>
                <span className="fx-row-main">
                  <span className="fx-row-title">{v.name}</span>
                  <span className="fx-row-meta">
                    {!grouped && v.trade && <span>{v.trade}</span>}
                    {v.contactName && <span>{v.contactName}</span>}
                    {v.phone && <span>{v.phone}</span>}
                    {!v.contactName && !v.phone && v.email && <span>{v.email}</span>}
                  </span>
                </span>
                <span className="fx-row-side">
                  {v.openCount ? (
                    <span className="fx-badge work">
                      {v.openCount} open {v.openCount === 1 ? "job" : "jobs"}
                    </span>
                  ) : null}
                  {v.itemCount ? (
                    <span className="fx-badge gray">
                      {v.itemCount} {v.itemCount === 1 ? "item" : "items"}
                    </span>
                  ) : null}
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
