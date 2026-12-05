"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteWorkOrder, editWorkOrder, setDueDate, setJobVendor, setPriority, setStatus, toggleFollow } from "@/lib/maintenance/actions";
import { can } from "@/lib/maintenance/rules";
import { shortDate } from "@/lib/maintenance/track";
import {
  DEPARTMENT_LABEL,
  DEPARTMENTS,
  PRIORITIES,
  PRIORITY_LABEL,
  type Area,
  type Item,
  type MxRole,
  type Priority,
  type Vendor,
  type WorkOrder,
} from "@/lib/maintenance/types";

// The quieter parts of a job page: the facts (with urgency and needed-by
// editable by whoever may change them), Follow, and Cancel / Delete at the
// foot of the page where nobody taps them by accident.

type Result = { ok: boolean; error?: string };

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const act = (fn: () => Promise<Result>, label: string) => {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "That didn't save. Try again.");
      setSaved(label);
      setTimeout(() => setSaved(null), 2000);
      router.refresh();
    });
  };
  return { pending, error, saved, act, start, setError, router };
}

export function JobFacts({
  wo,
  role,
  me,
  reporter,
  late,
  vendors = [],
  itemVendor = null,
}: {
  wo: WorkOrder;
  role: MxRole;
  me: string;
  reporter: string;
  late: boolean;
  /** The directory, for the team's vendor picker. */
  vendors?: Vendor[];
  /** Who services the job's equipment, offered when no vendor is set on the job. */
  itemVendor?: Pick<Vendor, "id" | "name" | "phone"> | null;
}) {
  const { pending, error, saved, act } = useAct();
  const edit = can(role, "priority", me, wo) && wo.status !== "done" && wo.status !== "cancelled";
  const pickVendor = can(role, "items", me) && wo.status !== "cancelled";
  const jobVendor = wo.vendorId ? (vendors.find((v) => v.id === wo.vendorId) ?? { id: wo.vendorId, name: wo.vendorName ?? "Vendor", phone: null }) : null;
  const shownVendor = jobVendor ?? itemVendor;
  return (
    <>
      <dl className="fx-dl">
        <div>
          <dt>Where</dt>
          <dd>
            {wo.areaName ?? "Not given"}
            {wo.spot && <span className="sub">{wo.spot}</span>}
          </dd>
        </div>
        {wo.itemId && (
          <div>
            <dt>Equipment</dt>
            <dd>
              <Link href={`/admin/fix-me/equipment/${wo.itemId}`} className="fx-link">
                {wo.itemName}
              </Link>
            </dd>
          </div>
        )}
        <div>
          <dt>Reported by</dt>
          <dd>{reporter}</dd>
        </div>
        <div>
          <dt>
            <label htmlFor="fx-urgency">Urgency</label>
          </dt>
          <dd>
            {edit ? (
              <select
                id="fx-urgency"
                value={wo.priority}
                disabled={pending}
                onChange={(e) => act(() => setPriority(wo.id, e.target.value as Priority), "Urgency saved")}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            ) : (
              <span className={wo.priority === "urgent" ? "urgent" : undefined}>{PRIORITY_LABEL[wo.priority]}</span>
            )}
          </dd>
        </div>
        <div>
          <dt>
            <label htmlFor="fx-needed">Needed by</label>
          </dt>
          <dd>
            {edit ? (
              <input
                id="fx-needed"
                type="date"
                defaultValue={wo.dueOn ?? ""}
                disabled={pending}
                className={late ? "late" : undefined}
                onBlur={(e) => e.target.value !== (wo.dueOn ?? "") && act(() => setDueDate(wo.id, e.target.value || null), "Date saved")}
              />
            ) : (
              <span className={late ? "late" : undefined}>{wo.dueOn ? `${late ? "Was needed " : ""}${shortDate(wo.dueOn)}` : "No date given"}</span>
            )}
          </dd>
        </div>
        {wo.timingNote && (
          <div>
            <dt>Best time</dt>
            <dd>{wo.timingNote}</dd>
          </div>
        )}
        {(pickVendor || shownVendor) && (
          <div>
            <dt>{pickVendor ? <label htmlFor="fx-vendor">Vendor</label> : "Vendor"}</dt>
            <dd>
              {pickVendor ? (
                <select
                  id="fx-vendor"
                  value={wo.vendorId ?? ""}
                  disabled={pending}
                  onChange={(e) => act(() => setJobVendor(wo.id, e.target.value || null), e.target.value ? "Vendor saved" : "Vendor taken off")}
                >
                  <option value="">{itemVendor ? "None called out" : "None"}</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              ) : (
                <Link href={`/admin/fix-me/vendors/${shownVendor!.id}`} className="fx-link">
                  {shownVendor!.name}
                </Link>
              )}
              {shownVendor && (
                <span className="sub">
                  {!jobVendor && (
                    <>Services this equipment: {pickVendor ? <Link href={`/admin/fix-me/vendors/${shownVendor.id}`}>{shownVendor.name}</Link> : null} </>
                  )}
                  {shownVendor.phone && <a href={`tel:${shownVendor.phone.replace(/[^\d+]/g, "")}`}>Call {shownVendor.phone}</a>}
                </span>
              )}
            </dd>
          </div>
        )}
      </dl>
      {error && (
        <div className="fx-notice err" role="alert">
          {error}
        </div>
      )}
      {saved && (
        <div className="fx-toast" role="status">
          {saved}
        </div>
      )}
    </>
  );
}

/**
 * "Edit details": the reporter fixing their own report (a typo, the wrong
 * area, a better description), or a tech tidying any job. Urgency and the
 * date are edited in place in the facts; this is the rest. Closed jobs are
 * history and aren't edited.
 */
export function EditDetails({ wo, areas, items }: { wo: WorkOrder; areas: Area[]; items: Item[] }) {
  const { pending, error, act, setError } = useAct();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(wo.title);
  const [details, setDetails] = useState(wo.details ?? "");
  const [areaId, setAreaId] = useState(wo.areaId ?? "");
  const [itemId, setItemId] = useState(wo.itemId ?? "");
  const [spot, setSpot] = useState(wo.spot ?? "");
  const [timingNote, setTimingNote] = useState(wo.timingNote ?? "");
  const here = areaId ? items.filter((i) => i.areaId === areaId) : items;

  const reset = () => {
    setTitle(wo.title);
    setDetails(wo.details ?? "");
    setAreaId(wo.areaId ?? "");
    setItemId(wo.itemId ?? "");
    setSpot(wo.spot ?? "");
    setTimingNote(wo.timingNote ?? "");
    setError(null);
  };

  if (!open)
    return (
      <button type="button" className="fx-editlink" onClick={() => setOpen(true)}>
        Edit details
      </button>
    );

  const save = () => {
    const fd = new FormData();
    fd.set("id", wo.id);
    fd.set("title", title);
    fd.set("details", details);
    fd.set("areaId", areaId);
    fd.set("itemId", itemId);
    fd.set("spot", spot);
    fd.set("timingNote", timingNote);
    act(async () => {
      const r = await editWorkOrder(fd);
      if (r.ok) setOpen(false);
      return r;
    }, "Saved");
  };

  return (
    <form
      className="fx-panel fx-editpanel"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <h2 className="fx-card-title">Edit details</h2>
      <label className="fx-field">
        <span className="fx-label">What&apos;s wrong</span>
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} required />
      </label>
      <label className="fx-field">
        <span className="fx-label">
          More detail <span className="opt">optional</span>
        </span>
        <textarea rows={3} value={details} onChange={(e) => setDetails(e.target.value)} />
      </label>
      <div className="fx-row2">
        <label className="fx-field">
          <span className="fx-label">Where</span>
          <select
            value={areaId}
            onChange={(e) => {
              setAreaId(e.target.value);
              if (itemId && !items.some((i) => i.id === itemId && i.areaId === e.target.value)) setItemId("");
            }}
          >
            <option value="">Not given</option>
            {DEPARTMENTS.map((d) => (
              <optgroup key={d} label={DEPARTMENT_LABEL[d]}>
                {areas
                  .filter((a) => a.department === d && (a.active || a.id === wo.areaId))
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="fx-field">
          <span className="fx-label">
            Equipment <span className="opt">optional</span>
          </span>
          <select
            value={itemId}
            onChange={(e) => {
              setItemId(e.target.value);
              const it = items.find((i) => i.id === e.target.value);
              if (it?.areaId) setAreaId(it.areaId);
            }}
          >
            <option value="">None</option>
            {here.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
                {i.tag ? ` (${i.tag})` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="fx-field">
        <span className="fx-label">
          Exactly where <span className="opt">optional</span>
        </span>
        <input type="text" value={spot} onChange={(e) => setSpot(e.target.value)} maxLength={200} placeholder="Back corner, by the walk-in" />
      </label>
      <label className="fx-field">
        <span className="fx-label">
          Best time to work on it <span className="opt">optional</span>
        </span>
        <input type="text" value={timingNote} onChange={(e) => setTimingNote(e.target.value)} maxLength={200} />
      </label>
      {error && (
        <div className="fx-notice err" role="alert">
          {error}
        </div>
      )}
      <div className="fx-btns">
        <button type="submit" className="fx-btn small" disabled={pending || !title.trim()}>
          {pending ? "Saving…" : "Save changes"}
        </button>
        <button
          type="button"
          className="fx-btn ghost small"
          disabled={pending}
          onClick={() => {
            reset();
            setOpen(false);
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export function FollowToggle({ id, following }: { id: string; following: boolean }) {
  const { pending, act } = useAct();
  return (
    <button
      className="fx-follow"
      aria-pressed={following}
      disabled={pending}
      onClick={() => act(() => toggleFollow(id), following ? "Unfollowed" : "Following")}
    >
      {following ? "Following" : "Follow"}
    </button>
  );
}

export function JobManage({ wo, role, me, team }: { wo: WorkOrder; role: MxRole; me: string; team: boolean }) {
  const { pending, error, act, start, setError, router } = useAct();
  const canCancel = can(role, "cancel", me, wo) && wo.status !== "cancelled" && wo.status !== "done";
  const canDelete = can(role, "delete", me, wo);
  if (!canCancel && !canDelete) return null;
  return (
    <div className="fx-manage">
      {canCancel && (
        <button
          className="fx-linkbtn"
          disabled={pending}
          onClick={() => {
            const reason = prompt("Why cancel it? (Duplicate, not a problem…)", "Duplicate");
            if (reason !== null) act(() => setStatus(wo.id, "cancelled", reason), "Cancelled");
          }}
        >
          {team ? "Cancel this job" : "Cancel my report"}
        </button>
      )}
      {canDelete && (
        <button
          className="fx-linkbtn danger"
          disabled={pending}
          onClick={() => {
            if (!confirm(`Delete #${wo.number} and its photos for good? Cancelling keeps the history; deleting doesn't.`)) return;
            setError(null);
            start(async () => {
              const r = await deleteWorkOrder(wo.id);
              if (!r.ok) return setError(r.error ?? "Couldn't delete it.");
              router.push("/admin/fix-me/jobs");
            });
          }}
        >
          Delete
        </button>
      )}
      {error && (
        <div className="fx-notice err" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
