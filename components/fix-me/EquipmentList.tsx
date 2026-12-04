"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CATEGORY_LABEL, type Category, type Item } from "@/lib/maintenance/types";
import Icon, { CATEGORY_ICON } from "./Icon";

// Equipment, grouped by where it lives. Search finds "cart 42" by its tag.

export function warrantyBadge(item: Pick<Item, "warrantyEndsOn">, today: string) {
  if (!item.warrantyEndsOn) return null;
  const days = Math.round((Date.parse(item.warrantyEndsOn) - Date.parse(today)) / 86400000);
  if (days < 0) return <span className="fx-badge gray">Out of warranty</span>;
  if (days <= 60) return <span className="fx-badge">Warranty ends in {days} d</span>;
  return <span className="fx-badge green">Under warranty</span>;
}

export default function EquipmentList({ items, today }: { items: Item[]; today: string }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Category | "">("");
  const [group, setGroup] = useState<"area" | "category">("area");

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter(
      (i) =>
        (!cat || i.category === cat) &&
        (!s || [i.name, i.tag, i.make, i.model, i.serial, i.areaName, i.vendorName].some((v) => v?.toLowerCase().includes(s))),
    );
  }, [items, q, cat]);

  const groups = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of shown) {
      const k = group === "area" ? (i.areaName ?? "No area") : CATEGORY_LABEL[i.category];
      m.set(k, [...(m.get(k) ?? []), i]);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [shown, group]);

  const cats = [...new Set(items.map((i) => i.category))];

  return (
    <>
      <div className="fx-search">
        <input type="search" placeholder="Search name, cart number, serial, vendor" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search equipment" />
        <select value={group} onChange={(e) => setGroup(e.target.value as "area" | "category")} aria-label="Group by">
          <option value="area">By area</option>
          <option value="category">By type</option>
        </select>
      </div>
      {cats.length > 1 && (
        <div className="fx-chips" role="toolbar" aria-label="Type">
          <button className="fx-chip" aria-pressed={!cat} onClick={() => setCat("")}>
            All <span className="n">{items.length}</span>
          </button>
          {cats.map((c) => (
            <button key={c} className="fx-chip" aria-pressed={cat === c} onClick={() => setCat(cat === c ? "" : c)}>
              {CATEGORY_LABEL[c]} <span className="n">{items.filter((i) => i.category === c).length}</span>
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 && <div className="fx-empty">{items.length ? "Nothing matches that search." : "No equipment yet."}</div>}
      {groups.map(([name, list]) => (
        <section key={name}>
          <h2 className="fx-h2">
            {name} <span className="count">{list.length}</span>
          </h2>
          <div className="fx-list">
            {list.map((i) => (
              <Link key={i.id} href={`/admin/fix-me/equipment/${i.id}`} className="fx-row fx-item-row">
                <span className="fx-item-ico">{i.category === "cart" && i.tag ? i.tag : <Icon name={CATEGORY_ICON[i.category]} />}</span>
                <span className="fx-row-main">
                  <span className="fx-row-title">{i.name}</span>
                  <span className="fx-row-meta">
                    {[i.make, i.model].filter(Boolean).join(" ") || CATEGORY_LABEL[i.category]}
                    {group === "category" && i.areaName && <span>{i.areaName}</span>}
                  </span>
                </span>
                <span className="fx-row-side">
                  {i.openCount ? <span className="fx-badge red">{i.openCount} open</span> : null}
                  {warrantyBadge(i, today)}
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
