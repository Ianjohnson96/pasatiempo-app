import Link from "next/link";
import { notFound } from "next/navigation";
import { JobRow, shortDate } from "@/components/fix-me/bits";
import { warrantyBadge } from "@/components/fix-me/bits";
import Icon, { CATEGORY_ICON } from "@/components/fix-me/Icon";
import { getItem, listSchedules } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can, isActive } from "@/lib/maintenance/rules";
import { addDays, describeRule } from "@/lib/maintenance/schedule";
import { CATEGORY_LABEL } from "@/lib/maintenance/types";

// One piece of equipment: what it is, its warranty, who services it, the
// recurring upkeep it gets, and every job ever logged against it. "Report a
// problem with this" opens the report form with it filled in.
export const dynamic = "force-dynamic";

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, ctx] = await Promise.all([params, pageCtx()]);
  const d = await getItem(id).catch(() => null);
  if (!d) notFound();
  const { item, history } = d;
  const schedules = (await listSchedules().catch(() => [])).filter((s) => s.itemId === item.id && s.active);
  const open = history.filter((w) => isActive(w.status));
  const done = history.filter((w) => !isActive(w.status));
  const yearAgo = addDays(ctx.today, -365);
  const lastYear = history.filter((w) => w.createdAt.slice(0, 10) >= yearAgo && !w.scheduleId).length;

  const fact = (k: string, v: React.ReactNode) => (
    <div className="fx-fact">
      <div className="k">{k}</div>
      <div className="v">{v || "—"}</div>
    </div>
  );

  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/equipment" className="fx-back">
        ‹ Equipment
      </Link>
      <div className="fx-headrow">
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <span className="fx-item-ico" style={{ width: 52, height: 52 }}>
            {item.category === "cart" && item.tag ? item.tag : <Icon name={CATEGORY_ICON[item.category]} />}
          </span>
          <div>
            <h1 className="fx-h1" style={{ marginBottom: 2 }}>
              {item.name}
            </h1>
            <div className="fx-hint" style={{ marginTop: 0 }}>
              {/* "Kitchen" equipment in the "Kitchen" says it once. */}
              {[CATEGORY_LABEL[item.category], item.areaName]
                .filter((v, i, a): v is string => !!v && a.findIndex((x) => x?.toLowerCase() === v.toLowerCase()) === i)
                .join(" · ")}
            </div>
          </div>
        </div>
        {can(ctx.role, "items", ctx.email) && (
          <Link href={`/admin/fix-me/equipment/${item.id}/edit`} className="fx-btn ghost small">
            Edit
          </Link>
        )}
      </div>

      <div className="fx-btns" style={{ margin: "14px 0" }}>
        <Link href={`/admin/fix-me/report?item=${item.id}`} className="fx-btn" style={{ flex: 1 }}>
          Report a problem with this
        </Link>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {warrantyBadge(item, ctx.today)}
        {open.length > 0 && <span className="fx-badge work">{open.length} open</span>}
        <span className="fx-badge gray">
          {lastYear} {lastYear === 1 ? "repair" : "repairs"} in the last year
        </span>
      </div>

      <div className="fx-facts">
        {fact("Make and model", [item.make, item.model].filter(Boolean).join(" "))}
        {fact("Number or tag", item.tag)}
        {fact("Serial", item.serial)}
        {fact("Bought", item.purchasedOn ? shortDate(item.purchasedOn) : null)}
        {fact("Warranty ends", item.warrantyEndsOn ? shortDate(item.warrantyEndsOn) : null)}
        {fact("Warranty notes", item.warrantyNotes)}
        {fact(
          "Vendor",
          item.vendorId ? (
            <Link href={`/admin/fix-me/vendors/${item.vendorId}`} className="fx-link">
              {item.vendorName}
            </Link>
          ) : (
            item.vendorName
          ),
        )}
        {fact(
          "Call or email",
          item.vendorPhone || item.vendorEmail ? (
            <>
              {item.vendorPhone && <a href={`tel:${item.vendorPhone.replace(/[^\d+]/g, "")}`}>{item.vendorPhone}</a>}
              {item.vendorPhone && item.vendorEmail && <br />}
              {item.vendorEmail && <a href={`mailto:${item.vendorEmail}`}>{item.vendorEmail}</a>}
            </>
          ) : null,
        )}
      </div>
      {item.notes && <p className="fx-details">{item.notes}</p>}

      {schedules.length > 0 && (
        <>
          <h2 className="fx-h2">Recurring upkeep</h2>
          <div className="fx-list">
            {schedules.map((s) => (
              <Link key={s.id} href={`/admin/fix-me/recurring/${s.id}`} className="fx-row fx-item-row">
                <span className="fx-item-ico">
                  <Icon name="repeat" />
                </span>
                <span className="fx-row-main">
                  <span className="fx-row-title">{s.title}</span>
                  <span className="fx-row-meta">{describeRule(s.rule, s.startOn)}</span>
                </span>
                <span className="fx-row-side">{s.nextDueOn && <span className="fx-badge">Next {shortDate(s.nextDueOn)}</span>}</span>
              </Link>
            ))}
          </div>
        </>
      )}

      {open.length > 0 && (
        <>
          <h2 className="fx-h2">
            Open now <span className="count">{open.length}</span>
          </h2>
          <div className="fx-list">
            {open.map((w) => (
              <JobRow key={w.id} wo={w} people={ctx.people} today={ctx.today} />
            ))}
          </div>
        </>
      )}

      <h2 className="fx-h2">
        History <span className="count">{done.length}</span>
      </h2>
      {done.length ? (
        <div className="fx-list">
          {done.map((w) => (
            <JobRow key={w.id} wo={w} people={ctx.people} today={ctx.today} />
          ))}
        </div>
      ) : (
        <div className="fx-empty">No past repairs logged yet.</div>
      )}
    </main>
  );
}
