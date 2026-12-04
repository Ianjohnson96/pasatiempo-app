"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteWorkOrder, setDueDate, setPriority, setStatus, toggleFollow } from "@/lib/maintenance/actions";
import { can, nameOf, primaryStep } from "@/lib/maintenance/rules";
import { HOLD_REASONS, PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, type MxPerson, type MxRole, type Priority, type Status, type WorkOrder } from "@/lib/maintenance/types";
import Icon from "./Icon";

// Everything you can do to a job, sized for a thumb.
//
// The team (Patrick and his assistant): Start, Waiting… (getting parts,
// vendor, delayed, scheduled, with an expected date) and Mark done. No
// assigning: whoever taps Start is shown as on it.
//
// The person who reported it: Mark completed (it's sorted) while it's open,
// and Still broken once the team has marked it done.
//
// Every button maps to a server action that checks the role again.

type Panel = null | "hold" | "done" | "complete" | "reopen";

const COMPLETE_REASONS = ["Fixed now", "Fixed itself", "No longer needed"] as const;

export default function JobControls({
  wo,
  role,
  me,
  people,
  following,
  today,
}: {
  wo: WorkOrder;
  role: MxRole;
  me: string;
  people: MxPerson[];
  following: boolean;
  today: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  // Waiting: start from what's there, so updating the expected date is one change.
  const known = HOLD_REASONS.find((r) => wo.holdReason?.startsWith(r));
  const [holdReason, setHoldReason] = useState<string>(known ?? HOLD_REASONS[0]);
  const [holdDetail, setHoldDetail] = useState(known ? (wo.holdReason ?? "").slice(known.length).replace(/^:\s*/, "") : (wo.holdReason ?? ""));
  const [expected, setExpected] = useState(wo.expectedOn ?? "");
  const [note, setNote] = useState("");
  const [why, setWhy] = useState<string>(COMPLETE_REASONS[0]);

  const team = can(role, "status", me, wo);
  const canComplete = !team && can(role, "complete", me, wo);
  const canReopen = !team && can(role, "reopen", me, wo);
  const canCancel = can(role, "cancel", me, wo) && wo.status !== "cancelled" && wo.status !== "done";
  const canDelete = can(role, "delete", me, wo);
  const active = wo.status === "open" || wo.status === "in_progress" || wo.status === "on_hold";
  const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) return setError((r as { error: string }).error);
      setToast(done);
      setTimeout(() => setToast(null), 2200);
      setPanel(null);
      setNote("");
      router.refresh();
    });
  }

  const move = (to: Status, reason?: string, exp?: string) =>
    run(
      () => setStatus(wo.id, to, reason, exp),
      to === "done"
        ? team
          ? "Marked done"
          : "Marked completed"
        : to === "in_progress"
          ? wo.status === "open"
            ? "Started"
            : "Back to work"
          : to === "on_hold"
            ? "Marked as waiting"
            : to === "open"
              ? "Reopened"
              : `Moved to ${STATUS_LABEL[to]}`,
    );

  const step = primaryStep(wo.status);
  const onIt = wo.assignee ? (wo.assignee === me ? "You" : nameOf(wo.assignee, people)) : null;

  return (
    <div className="fx-card" style={{ marginTop: 12 }}>
      {team && (
        <>
          <div className="fx-steps">
            {active ? (
              <>
                {wo.status !== "in_progress" && (
                  <button className="fx-btn" disabled={pending} onClick={() => move("in_progress")}>
                    {step.to === "in_progress" ? step.label : "Start"}
                  </button>
                )}
                <button className={`fx-btn${wo.status === "in_progress" ? "" : " ghost"}`} disabled={pending} onClick={() => toggle("done")}>
                  <Icon name="check" /> Mark done
                </button>
                <button className="fx-btn ghost" disabled={pending} onClick={() => toggle("hold")}>
                  {wo.status === "on_hold" ? "Update waiting" : "Waiting…"}
                </button>
              </>
            ) : (
              <button className="fx-btn ghost" disabled={pending} onClick={() => move("open")}>
                Reopen
              </button>
            )}
          </div>

          {panel === "done" && (
            <div className="fx-holdbox">
              <label className="fx-field">
                <span className="fx-label">
                  What was done? <span className="opt">optional, but it builds the equipment&apos;s history</span>
                </span>
                <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Replaced the drain line, tested for 10 minutes." />
              </label>
              <button className="fx-btn block" disabled={pending} onClick={() => move("done", note)}>
                Mark done
              </button>
              <p className="fx-hint" style={{ margin: "8px 0 0" }}>
                {wo.reportedBy === "scheduled" ? "The next one is scheduled automatically." : `${nameOf(wo.reportedBy, people)} is told it's fixed.`}
              </p>
            </div>
          )}

          {panel === "hold" && (
            <div className="fx-holdbox">
              <span className="fx-label">What is it waiting on?</span>
              <div className="fx-pick" style={{ marginBottom: 10 }}>
                {HOLD_REASONS.map((r) => (
                  <button key={r} type="button" aria-pressed={holdReason === r} onClick={() => setHoldReason(r)}>
                    {r}
                  </button>
                ))}
              </div>
              <label className="fx-field">
                <span className="fx-label">
                  {holdReason === "Other" ? (
                    "Say what it's waiting on"
                  ) : (
                    <>
                      Detail <span className="opt">optional</span>
                    </>
                  )}
                </span>
                <input
                  type="text"
                  value={holdDetail}
                  onChange={(e) => setHoldDetail(e.target.value)}
                  maxLength={160}
                  placeholder={holdReason === "Getting parts" ? "Float valve, ordered from Grainger" : holdReason === "Scheduled" ? "Tuesday morning, before the shop opens" : "Anything the reporter should know"}
                />
              </label>
              <label className="fx-field">
                <span className="fx-label">
                  Expected by <span className="opt">optional, shown to the reporter</span>
                </span>
                <input type="date" min={today} value={expected} onChange={(e) => setExpected(e.target.value)} />
              </label>
              <button
                className="fx-btn block"
                disabled={pending || (holdReason === "Other" && !holdDetail.trim())}
                onClick={() => move("on_hold", holdReason === "Other" ? holdDetail : [holdReason, holdDetail.trim()].filter(Boolean).join(": "), expected || undefined)}
              >
                {wo.status === "on_hold" ? "Save" : "Mark as waiting"}
              </button>
            </div>
          )}
        </>
      )}

      {canComplete && (
        <>
          <button className="fx-btn ghost" disabled={pending} onClick={() => toggle("complete")}>
            <Icon name="check" /> Mark completed
          </button>
          {panel === "complete" && (
            <div className="fx-holdbox">
              <span className="fx-label">Is it sorted?</span>
              <div className="fx-pick" style={{ marginBottom: 10 }}>
                {COMPLETE_REASONS.map((r) => (
                  <button key={r} type="button" aria-pressed={why === r} onClick={() => setWhy(r)}>
                    {r}
                  </button>
                ))}
              </div>
              <input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Anything to add (optional)" />
              <button className="fx-btn block" style={{ marginTop: 10 }} disabled={pending} onClick={() => move("done", [why, note.trim()].filter(Boolean).join(": "))}>
                Mark completed
              </button>
              <p className="fx-hint" style={{ margin: "8px 0 0" }}>
                The maintenance team is told, so nobody goes out for it.
              </p>
            </div>
          )}
        </>
      )}

      {canReopen && (
        <>
          <button className="fx-btn ghost" disabled={pending} onClick={() => toggle("reopen")}>
            Still broken
          </button>
          {panel === "reopen" && (
            <div className="fx-holdbox">
              <label className="fx-field">
                <span className="fx-label">What&apos;s still wrong?</span>
                <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Leaking again this morning." />
              </label>
              <button className="fx-btn block" disabled={pending || !note.trim()} onClick={() => move("open", note)}>
                Reopen it
              </button>
              <p className="fx-hint" style={{ margin: "8px 0 0" }}>
                It goes back to the maintenance team as New.
              </p>
            </div>
          )}
        </>
      )}

      <div className="fx-facts" style={{ margin: team || canComplete || canReopen ? "14px 0 0" : 0 }}>
        <div className="fx-fact">
          <div className="k">On it</div>
          <div className="v">{active && onIt ? onIt : active ? "Nobody yet" : "—"}</div>
        </div>
        <div className="fx-fact">
          <div className="k">Urgency</div>
          {can(role, "priority", me, wo) ? (
            <select value={wo.priority} disabled={pending} onChange={(e) => run(() => setPriority(wo.id, e.target.value as Priority), "Urgency changed")}>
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
          <div className="k">Needed by</div>
          {can(role, "priority", me, wo) ? (
            <input type="date" defaultValue={wo.dueOn ?? ""} disabled={pending} onBlur={(e) => e.target.value !== (wo.dueOn ?? "") && run(() => setDueDate(wo.id, e.target.value || null), "Date saved")} />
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

      {(canCancel || canDelete) && (
        <div className="fx-btns" style={{ marginTop: 12 }}>
          {canCancel && (
            <button
              className="fx-btn ghost small"
              disabled={pending}
              onClick={() => {
                const reason = prompt("Why cancel it? (Duplicate, not a problem…)", "Duplicate");
                if (reason !== null) move("cancelled", reason);
              }}
            >
              {team ? "Cancel job" : "Cancel my report"}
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
