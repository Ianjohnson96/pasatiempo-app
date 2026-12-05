import Link from "next/link";
import { notFound } from "next/navigation";
import { JobRow, monogram } from "@/components/fix-me/bits";
import Icon, { CATEGORY_ICON } from "@/components/fix-me/Icon";
import { getVendor } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can, isActive } from "@/lib/maintenance/rules";
import { CATEGORY_LABEL } from "@/lib/maintenance/types";

// One vendor: how to reach them (a tap to call), the equipment they look
// after, and every job they were called out for or that was on their
// equipment, open ones first.
export const dynamic = "force-dynamic";

export default async function VendorPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, ctx] = await Promise.all([params, pageCtx()]);
  const d = await getVendor(id).catch(() => null);
  if (!d) notFound();
  const { vendor: v, items, jobs } = d;
  const open = jobs.filter((w) => isActive(w.status));
  const past = jobs.filter((w) => !isActive(w.status));
  const tel = v.phone ? `tel:${v.phone.replace(/[^\d+]/g, "")}` : null;
  const site = v.website?.replace(/^https?:\/\//i, "").replace(/\/$/, "");

  const fact = (k: string, val: React.ReactNode, wide = false) => (
    <div className={wide ? "fx-fact wide" : "fx-fact"}>
      <div className="k">{k}</div>
      <div className="v">{val || "—"}</div>
    </div>
  );

  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/vendors" className="fx-back">
        ‹ Vendors
      </Link>
      <div className="fx-headrow">
        <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
          <span className="fx-item-ico fx-vendor-mono" style={{ width: 52, height: 52 }} aria-hidden>
            {monogram(v.name)}
          </span>
          <div style={{ minWidth: 0 }}>
            <h1 className="fx-h1" style={{ marginBottom: 2 }}>
              {v.name}
            </h1>
            {v.trade && (
              <div className="fx-hint" style={{ marginTop: 0 }}>
                {v.trade}
              </div>
            )}
          </div>
        </div>
        {can(ctx.role, "items", ctx.email) && (
          <Link href={`/admin/fix-me/vendors/${v.id}/edit`} className="fx-btn ghost small">
            Edit
          </Link>
        )}
      </div>

      {(tel || v.email || v.website) && (
        <div className="fx-btns fx-vendor-reach">
          {tel && (
            <a href={tel} className="fx-btn">
              <Icon name="phone" /> Call {v.phone}
            </a>
          )}
          {v.email && (
            <a href={`mailto:${v.email}`} className="fx-btn ghost">
              <Icon name="mail" /> Email
            </a>
          )}
          {v.website && (
            <a href={v.website} className="fx-btn ghost" target="_blank" rel="noreferrer">
              <Icon name="globe" /> Website
            </a>
          )}
        </div>
      )}

      <div className="fx-facts">
        {fact("Who to ask for", v.contactName)}
        {fact("Phone", v.phone && tel ? <a href={tel}>{v.phone}</a> : null)}
        {fact("Email", v.email ? <a href={`mailto:${v.email}`}>{v.email}</a> : null, true)}
        {fact(
          "Website",
          v.website ? (
            <a href={v.website} target="_blank" rel="noreferrer">
              {site}
            </a>
          ) : null,
          true,
        )}
        {fact("Our account number", v.accountNo)}
      </div>
      {v.notes && <p className="fx-details">{v.notes}</p>}

      <h2 className="fx-h2">
        Looks after <span className="count">{items.length}</span>
      </h2>
      {items.length ? (
        <div className="fx-list">
          {items.map((i) => (
            <Link key={i.id} href={`/admin/fix-me/equipment/${i.id}`} className="fx-row fx-item-row">
              <span className="fx-item-ico">{i.category === "cart" && i.tag ? i.tag : <Icon name={CATEGORY_ICON[i.category]} />}</span>
              <span className="fx-row-main">
                <span className="fx-row-title">{i.name}</span>
                <span className="fx-row-meta">
                  {[i.make, i.model].filter(Boolean).join(" ") || CATEGORY_LABEL[i.category]}
                  {i.areaName && <span>{i.areaName}</span>}
                </span>
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="fx-empty">No equipment linked yet. Pick this vendor under &ldquo;Who services it&rdquo; on a piece of equipment.</div>
      )}

      {open.length > 0 && (
        <>
          <h2 className="fx-h2">
            Open jobs <span className="count">{open.length}</span>
          </h2>
          <div className="fx-list">
            {open.map((w) => (
              <JobRow key={w.id} wo={w} people={ctx.people} today={ctx.today} />
            ))}
          </div>
        </>
      )}

      <h2 className="fx-h2">
        Past jobs <span className="count">{past.length}</span>
      </h2>
      {past.length ? (
        <div className="fx-list">
          {past.map((w) => (
            <JobRow key={w.id} wo={w} people={ctx.people} today={ctx.today} />
          ))}
        </div>
      ) : (
        <div className="fx-empty">No jobs with them yet.</div>
      )}
    </main>
  );
}
