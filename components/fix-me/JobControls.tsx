"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setStatus } from "@/lib/maintenance/actions";
import { can, nameOf } from "@/lib/maintenance/rules";
import { HOLD_REASONS, STATUS_LABEL, type MxPerson, type MxRole, type Status, type WorkOrder } from "@/lib/maintenance/types";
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
// Every button maps to a server action that checks the role again. The
// facts (urgency, needed by), Follow and Cancel/Delete live in JobExtras.

type Panel = null | "hold" | "done" | "complete" | "reopen";

const COMPLETE_REASONS = ["Fixed now", "Fixed itself", "No longer needed"] as const;

export default function JobControls({
  wo,
  role,
  me,
  people,
  today,
}: {
  wo: WorkOrder;
  role: MxRole;
  me: string;
  people: MxPerson[];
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

  if (!team && !canComplete && !canReopen) return null;

  // The team's one obvious next step, big; the others beside it.
  const primary: { label: string; act: () => void; icon?: boolean } | null = !active
    ? null
    : wo.status === "in_progress"
      ? { label: "Mark done", act: () => toggle("done"), icon: true }
      : { label: wo.status === "on_hold" ? "Back to work" : "Start", act: () => move("in_progress") };

  return (
    <section className="fx-actions" aria-label="Update this job">
      {team && (
        <>
          {active ? (
            <div className="fx-actbar">
              {primary && (
                <button className="fx-btn big" disabled={pending} aria-expanded={primary.icon ? panel === "done" : undefined} onClick={primary.act}>
                  {primary.icon && <Icon name="check" />} {primary.label}
                </button>
              )}
              <div className="fx-actbar-row">
                <button className="fx-btn ghost" disabled={pending} aria-expanded={panel === "hold"} onClick={() => toggle("hold")}>
                  {wo.status === "on_hold" ? "Update waiting" : "Waiting on something"}
                </button>
                {wo.status !== "in_progress" && (
                  <button className="fx-btn ghost" disabled={pending} aria-expanded={panel === "done"} onClick={() => toggle("done")}>
                    <Icon name="check" /> Mark done
                  </button>
                )}
              </div>
            </div>
          ) : (
            <button className="fx-btn ghost" disabled={pending} onClick={() => move("open")}>
              Reopen
            </button>
          )}

          {panel === "done" && (
            <div className="fx-panel">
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
            <div className="fx-panel">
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
            <div className="fx-panel">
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
            <div className="fx-panel">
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

      {error && (
        <div className="fx-notice err" role="alert" style={{ marginTop: 10, marginBottom: 0 }}>
          {error}
        </div>
      )}
      {toast && (
        <div className="fx-toast" role="status">
          {toast}
        </div>
      )}
    </section>
  );
}
