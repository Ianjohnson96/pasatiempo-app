"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteWorkOrder, setDueDate, setPriority, setStatus, toggleFollow } from "@/lib/maintenance/actions";
import { can } from "@/lib/maintenance/rules";
import { shortDate } from "@/lib/maintenance/track";
import { PRIORITIES, PRIORITY_LABEL, type MxRole, type Priority, type WorkOrder } from "@/lib/maintenance/types";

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
}: {
  wo: WorkOrder;
  role: MxRole;
  me: string;
  reporter: string;
  late: boolean;
}) {
  const { pending, error, saved, act } = useAct();
  const edit = can(role, "priority", me, wo) && wo.status !== "done" && wo.status !== "cancelled";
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
              <select id="fx-urgency" value={wo.priority} disabled={pending} onChange={(e) => act(() => setPriority(wo.id, e.target.value as Priority), "Urgency saved")}>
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

export function FollowToggle({ id, following }: { id: string; following: boolean }) {
  const { pending, act } = useAct();
  return (
    <button className="fx-follow" aria-pressed={following} disabled={pending} onClick={() => act(() => toggleFollow(id), following ? "Unfollowed" : "Following")}>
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
