"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { assign, deleteWorkOrder, setDueDate, setPriority, setStatus, toggleFollow } from "@/lib/maintenance/actions";
import { can, nextStatuses, primaryStep } from "@/lib/maintenance/rules";
import { HOLD_REASONS, PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, type MxPerson, type MxRole, type Priority, type Status, type WorkOrder } from "@/lib/maintenance/types";
import Icon from "./Icon";

// Everything you can do to a job, sized for a thumb: the one likely next step
// as a big button ("Start work", "Mark done"), the rest beside it. Every
// button maps to a server action that checks the role again.

export default function JobControls({
  wo,
  role,
  me,
  people,
  following,
}: {
  wo: WorkOrder;
  role: MxRole;
  me: string;
  people: MxPerson[];
  following: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [holding, setHolding] = useState(false);
  const [holdReason, setHoldReason] = useState<string>(HOLD_REASONS[0]);
  const [holdOther, setHoldOther] = useState("");
  const [doneNote, setDoneNote] = useState("");
  const [finishing, setFinishing] = useState(false);

  const canStatus = can(role, "status", me, wo);
  const canAssign = can(role, "assign", me, wo);
  const canCancel = can(role, "cancel", me, wo);
  const canDelete = can(role, "delete", me, wo);
  const team = people.filter((p) => p.role !== "reporter");

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) return setError((r as { error: string }).error);
      setToast(done);
      setTimeout(() => setToast(null), 2200);
      setHolding(false);
      setFinishing(false);
      router.refresh();
    });
  }

  const move = (to: Status, reason?: string) =>
    run(() => setStatus(wo.id, to, reason), to === "done" ? "Marked done" : to === "in_progress" ? (wo.status === "open" ? "Started" : "Resumed") : `Moved to ${STATUS_LABEL[to]}`);

  const step = primaryStep(wo.status);
  const others = nextStatuses(wo.status).filter((s) => s !== step.to && s !== "cancelled" && s !== "open");

  return (
    <div className="fx-card" style={{ marginTop: 12 }}>
      {canStatus && (
        <>
          <div className="fx-steps">
            {step.to === "done" ? (
              <button className="fx-btn" disabled={pending} onClick={() => setFinishing((v) => !v)}>
                <Icon name="check" /> Mark done
              </button>
            ) : (
              <button className="fx-btn" disabled={pending} onClick={() => move(step.to)}>
                {step.label}
              </button>
            )}
            {others.map((s) =>
              s === "on_hold" ? (
                <button key={s} className="fx-btn ghost" disabled={pending} onClick={() => setHolding((v) => !v)}>
                  Put on hold
                </button>
              ) : s === "done" ? (
                <button key={s} className="fx-btn ghost" disabled={pending} onClick={() => setFinishing((v) => !v)}>
                  Mark done
                </button>
              ) : (
                <button key={s} className="fx-btn ghost" disabled={pending} onClick={() => move(s)}>
                  {s === "in_progress" ? "Start work" : STATUS_LABEL[s]}
                </button>
              ),
            )}
          </div>

          {finishing && (
            <div className="fx-holdbox">
              <label className="fx-field">
                <span className="fx-label">
                  What was done? <span className="opt">optional, but the next person will thank you</span>
                </span>
                <textarea rows={2} value={doneNote} onChange={(e) => setDoneNote(e.target.value)} placeholder="Replaced the drain line, tested for 10 minutes." />
              </label>
              <button className="fx-btn block" disabled={pending} onClick={() => move("done", doneNote)}>
                Mark done
              </button>
            </div>
          )}

          {holding && (
            <div className="fx-holdbox">
              <span className="fx-label">What is it waiting on?</span>
              <div className="fx-pick" style={{ marginBottom: 10 }}>
                {HOLD_REASONS.map((r) => (
                  <button key={r} type="button" aria-pressed={holdReason === r} onClick={() => setHoldReason(r)}>
                    {r}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={holdOther}
                onChange={(e) => setHoldOther(e.target.value)}
                placeholder={holdReason === "Other" ? "Say what it's waiting on" : "Add a detail (part number, vendor, date)"}
              />
              <button
                className="fx-btn block"
                style={{ marginTop: 10 }}
                disabled={pending}
                onClick={() => move("on_hold", holdReason === "Other" ? holdOther : [holdReason, holdOther.trim()].filter(Boolean).join(": "))}
              >
                Put on hold
              </button>
            </div>
          )}
        </>
      )}

      <div className="fx-facts" style={{ margin: canStatus ? "14px 0 0" : 0 }}>
        <div className="fx-fact">
          <div className="k">Assigned to</div>
          {canAssign ? (
            <select value={wo.assignee ?? ""} disabled={pending} onChange={(e) => run(() => assign(wo.id, e.target.value || null), e.target.value ? "Assigned" : "Unassigned")}>
              <option value="">Nobody yet</option>
              {team.map((p) => (
                <option key={p.email} value={p.email}>
                  {p.email === me ? `Me (${p.name || p.email})` : p.name || p.email}
                </option>
              ))}
            </select>
          ) : (
            <div className="v">{wo.assignee ? people.find((p) => p.email === wo.assignee)?.name || wo.assignee : "Nobody yet"}</div>
          )}
          {canAssign && !wo.assignee && (
            <button className="fx-linkbtn" disabled={pending} onClick={() => run(() => assign(wo.id, me), "It's yours")}>
              Take it
            </button>
          )}
        </div>
        <div className="fx-fact">
          <div className="k">Priority</div>
          {can(role, "priority", me, wo) ? (
            <select value={wo.priority} disabled={pending} onChange={(e) => run(() => setPriority(wo.id, e.target.value as Priority), "Priority changed")}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABEL[p]}
                </option>
              ))}
            </select>
          ) : (
            <div className="v">{PRIORITY_LABEL[wo.priority]}</div>
          )}
        </div>
        <div className="fx-fact">
          <div className="k">Due</div>
          {can(role, "priority", me, wo) ? (
            <input type="date" defaultValue={wo.dueOn ?? ""} disabled={pending} onBlur={(e) => e.target.value !== (wo.dueOn ?? "") && run(() => setDueDate(wo.id, e.target.value || null), "Due date saved")} />
          ) : (
            <div className="v">{wo.dueOn ?? "No date"}</div>
          )}
        </div>
        <div className="fx-fact">
          <div className="k">Updates</div>
          <button className="fx-linkbtn" disabled={pending} onClick={() => run(() => toggleFollow(wo.id), following ? "Unfollowed" : "Following")}>
            {following ? "Following ✓" : "Follow this job"}
          </button>
        </div>
      </div>

      {(canCancel || canDelete || (canStatus && (wo.status === "done" || wo.status === "cancelled"))) && (
        <div className="fx-btns" style={{ marginTop: 12 }}>
          {canCancel && wo.status !== "cancelled" && wo.status !== "done" && (
            <button
              className="fx-btn ghost small"
              disabled={pending}
              onClick={() => {
                const why = prompt("Why cancel it? (Duplicate, not a problem…)", "Duplicate");
                if (why !== null) move("cancelled", why);
              }}
            >
              Cancel job
            </button>
          )}
          {canDelete && (
            <button
              className="fx-btn danger small"
              disabled={pending}
              onClick={() => {
                if (!confirm(`Delete #${wo.number} and its photos for good? Cancelling keeps the history; deleting doesn't.`)) return;
                start(async () => {
                  const r = await deleteWorkOrder(wo.id);
                  if (!r.ok) return setError(r.error);
                  router.push("/admin/fix-me/jobs");
                });
              }}
            >
              Delete
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="fx-notice err" role="alert" style={{ marginTop: 12, marginBottom: 0 }}>
          {error}
        </div>
      )}
      {toast && (
        <div className="fx-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
