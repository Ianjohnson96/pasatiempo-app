"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { shortDate } from "@/lib/maintenance/track";
import {
  CATEGORY_LABEL,
  type Category,
  type Item,
} from "@/lib/maintenance/types";
import Icon, { CATEGORY_ICON } from "./Icon";
import SearchBox from "./SearchBox";

// Equipment, grouped by where it lives. Search finds "cart 42" by its tag.
// "Needs work" is anything with a job still open; "Warranty ending" is
// anything whose warranty runs out in the next 60 days, so a repair can go
// to the maker while it's still covered.

function daysTo(d: string, today: string): number {
  return Math.round((Date.parse(d) - Date.parse(today)) / 86400000);
}

/** The warranty, as a badge. In the list (`quiet`), an expired one says nothing: it's on the item's page. */
export function warrantyBadge(
  item: Pick<Item, "warrantyEndsOn">,
  today: string,
  quiet = false,
) {
  if (!item.warrantyEndsOn) return null;
  const days = daysTo(item.warrantyEndsOn, today);
  if (days < 0)
    return quiet ? null : (
      <span className="fx-badge gray">Out of warranty</span>
    );
  if (days <= WARRANTY_SOON)
    return (
      <span
        className="fx-badge"
        title={`Warranty ends ${shortDate(item.warrantyEndsOn)}`}
      >
        Warranty to {shortDate(item.warrantyEndsOn).replace(/^\w+, /, "")}
      </span>
    );
  return <span className="fx-badge green">Under warranty</span>;
}

const WARRANTY_SOON = 60;
type Show = "all" | "work" | "warranty";

export default function EquipmentList({
  items,
  today,
}: {
  items: Item[];
  today: string;
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Category | "">("");
  const [show, setShow] = useState<Show>("all");
  const isShown = (i: Item, s: Show) =>
    s === "all" ||
    (s === "work"
      ? !!i.openCount
      : !!i.warrantyEndsOn &&
        daysTo(i.warrantyEndsOn, today) >= 0 &&
        daysTo(i.warrantyEndsOn, today) <= WARRANTY_SOON);
  const [group, setGroup] = useState<"area" | "category">("area");

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter(
      (i) =>
        (!cat || i.category === cat) &&
        isShown(i, show) &&
        (!s ||
          [
            i.name,
            i.tag,
            i.make,
            i.model,
            i.serial,
            i.areaName,
            i.vendorName,
          ].some((v) => v?.toLowerCase().includes(s))),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isShown only reads today
  }, [items, q, cat, show, today]);

  const groups = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of shown) {
      const k =
        group === "area"
          ? (i.areaName ?? "No area")
          : CATEGORY_LABEL[i.category];
      m.set(k, [...(m.get(k) ?? []), i]);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [shown, group]);

  const cats = [...new Set(items.map((i) => i.category))];

  return (
    <>
      <div className="fx-search">
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder="Search equipment"
          label="Search equipment"
        />
        <select
          value={group}
          onChange={(e) => setGroup(e.target.value as "area" | "category")}
          aria-label="Group by"
        >
          <option value="area">By area</option>
          <option value="category">By type</option>
        </select>
      </div>
      <div className="fx-chips" role="toolbar" aria-label="Show">
        {(
          [
            ["all", "All"],
            ["work", "Needs work"],
            ["warranty", "Warranty ending"],
          ] as [Show, string][]
        ).map(([k, label]) => {
          const n = items.filter((i) => isShown(i, k)).length;
          return (
            <button
              key={k}
              className={`fx-chip${n === 0 && show !== k ? " zero" : ""}`}
              aria-pressed={show === k}
              onClick={() => setShow(k)}
            >
              {label} <span className="n">{n}</span>
            </button>
          );
        })}
        {cats.length > 1 && (
          <span className="fx-chips-sep" aria-hidden="true" />
        )}
        {cats.length > 1 &&
          cats.map((c) => (
            <button
              key={c}
              className="fx-chip"
              aria-pressed={cat === c}
              onClick={() => setCat(cat === c ? "" : c)}
            >
              {CATEGORY_LABEL[c]}{" "}
              <span className="n">
                {items.filter((i) => i.category === c).length}
              </span>
            </button>
          ))}
      </div>
      {(q.trim() || cat || show !== "all") && shown.length > 0 && (
        <p className="fx-results" role="status">
          <span>
            {shown.length} of {items.length}
            {q.trim() && <> matching &ldquo;{q.trim()}&rdquo;</>}
          </span>
          <button
            type="button"
            className="fx-linkbtn"
            onClick={() => {
              setQ("");
              setCat("");
              setShow("all");
            }}
          >
            Show everything
          </button>
        </p>
      )}
      {shown.length === 0 && (
        <div className="fx-empty">
          <strong>
            {show === "work" && !q.trim()
              ? "Nothing needs work"
              : show === "warranty" && !q.trim()
                ? "No warranties ending soon"
                : "Nothing matches"}
          </strong>
          {show !== "all" && !q.trim()
            ? "Every piece of equipment here is in order."
            : "Try other words, or a cart's number on its own."}
        </div>
      )}
      {groups.map(([name, list]) => (
        <section key={name}>
          <h2 className="fx-h2">
            {name} <span className="count">{list.length}</span>
          </h2>
          <div className="fx-list">
            {list.map((i) => (
              <Link
                key={i.id}
                href={`/admin/fix-me/equipment/${i.id}`}
                className="fx-row fx-item-row"
              >
                <span className="fx-item-ico">
                  {i.category === "cart" && i.tag ? (
                    i.tag
                  ) : (
                    <Icon name={CATEGORY_ICON[i.category]} />
                  )}
                </span>
                <span className="fx-row-main">
                  <span className="fx-row-title">{i.name}</span>
                  <span className="fx-row-meta">
                    {[i.make, i.model].filter(Boolean).join(" ") ||
                      CATEGORY_LABEL[i.category]}
                    {i.tag && i.category !== "cart" && <span>Tag {i.tag}</span>}
                    {group === "category" && i.areaName && (
                      <span>{i.areaName}</span>
                    )}
                  </span>
                </span>
                <span className="fx-row-side">
                  {i.openCount ? (
                    <span className="fx-badge red">
                      {i.openCount} open {i.openCount === 1 ? "job" : "jobs"}
                    </span>
                  ) : null}
                  {warrantyBadge(i, today, true)}
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
