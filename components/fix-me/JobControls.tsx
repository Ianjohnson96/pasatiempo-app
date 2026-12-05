"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { assign, markDone, moveInQueue, setStatus } from "@/lib/maintenance/actions";
import { placeText, type QueueMove } from "@/lib/maintenance/queue";
import { can, nameOf } from "@/lib/maintenance/rules";
import { HOLD_REASONS, STATUS_LABEL, type MxPerson, type MxRole, type Status, type WorkOrder } from "@/lib/maintenance/types";
import Icon from "./Icon";
import PhotoPicker, { type Shot } from "./PhotoPicker";

// Everything you can do to a job, sized for a thumb.
//
// The team (Patrick and his assistant): Start, Waiting… (getting parts,
// vendor, delayed, scheduled, with an expected date) and Mark done. No
// assigning: whoever taps Start is shown as on it.
//
// Only Patrick and his assistant see these: reporters and the admin don't
// work jobs.
//
// Every button maps to a server action that checks the role again. The
// facts (urgency, needed by), Follow and Cancel/Delete live in JobExtras.

type Panel = null | "hold" | "done";

export default function JobControls({ wo, role, me, people, today }: { wo: WorkOrder; role: MxRole; me: string; people: MxPerson[]; today: string }) {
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
  const [after, setAfter] = useState<Shot[]>([]);

  const team = can(role, "status", me, wo);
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
      setAfter([]);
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

  const canAssign = can(role, "assign", me, wo) && active;
  const canQueue = can(role, "queue", me, wo) && wo.status === "open";
  // Only the techs work jobs, and admins hand them out; reporters see the
  // job and its track.
  if (!team && !canAssign) return null;
  const techs = people.filter((p) => p.role === "tech");
  const first = (email: string) => (email === me ? "Me" : nameOf(email, people).split(" ")[0]);
  const queue = (m: QueueMove, done: string) => run(() => moveInQueue(wo.id, m), done);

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

          {canQueue && (
            <div className="fx-qrow" role="group" aria-label="Queue">
              {wo.queuePlace ? (
                <>
                  <span className="fx-qplace">{placeText(wo.queuePlace)}</span>
                  <button
                    className="fx-btn ghost small"
                    disabled={pending || wo.queuePlace === 1}
                    onClick={() => queue("up", "Moved up")}
                    aria-label="Move up the queue"
                  >
                    Move up
                  </button>
                  <button className="fx-btn ghost small" disabled={pending} onClick={() => queue("down", "Moved down")} aria-label="Move down the queue">
                    Move down
                  </button>
                  {wo.queuePlace > 1 && (
                    <button className="fx-btn ghost small" disabled={pending} onClick={() => queue("next", "Next up")}>
                      Do next
                    </button>
                  )}
                  <button className="fx-linkbtn" disabled={pending} onClick={() => queue("remove", "Out of the queue")}>
                    Take out of the queue
                  </button>
                </>
              ) : (
                <>
                  <span className="fx-qplace muted">Not in the queue</span>
                  <button className="fx-btn ghost small" disabled={pending} onClick={() => queue("add", "Added to the queue")}>
                    Add to queue
                  </button>
                  <button className="fx-btn ghost small" disabled={pending} onClick={() => queue("next", "Next up")}>
                    Do next
                  </button>
                </>
              )}
            </div>
          )}

          {panel === "done" && (
            <div className="fx-panel">
              <label className="fx-field">
                <span className="fx-label">
                  What was done? <span className="opt">optional, but it builds the equipment&apos;s history</span>
                </span>
                <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Replaced the drain line, tested for 10 minutes." />
              </label>
              <div className="fx-field fx-afterphoto">
                <span className="fx-label">
                  After photo <span className="opt">optional: shows the reporter it&apos;s fixed</span>
                </span>
                <PhotoPicker shots={after} onChange={setAfter} max={3} />
              </div>
              <button
                className="fx-btn block"
                disabled={pending}
                onClick={() => {
                  const fd = new FormData();
                  fd.set("id", wo.id);
                  fd.set("note", note);
                  for (const a of after) fd.append("photos", a.file);
                  run(() => markDone(fd), after.length ? "Marked done, with the photo" : "Marked done");
                }}
              >
                {pending ? "Saving…" : "Mark done"}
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
                  placeholder={
                    holdReason === "Getting parts"
                      ? "Float valve, ordered from Grainger"
                      : holdReason === "Scheduled"
                        ? "Tuesday morning, before the shop opens"
                        : "Anything the reporter should know"
                  }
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
                onClick={() =>
                  move("on_hold", holdReason === "Other" ? holdDetail : [holdReason, holdDetail.trim()].filter(Boolean).join(": "), expected || undefined)
                }
              >
                {wo.status === "on_hold" ? "Save" : "Mark as waiting"}
              </button>
            </div>
          )}
        </>
      )}

      {canAssign && techs.length > 0 && (
        <div className="fx-qrow" role="group" aria-label="Who's doing it">
          <span className="fx-qplace">Who&apos;s doing it</span>
          {techs.map((t) => (
            <button
              key={t.email}
              type="button"
              className="fx-chip"
              aria-pressed={wo.assignee === t.email}
              disabled={pending}
              onClick={() =>
                run(() => assign(wo.id, wo.assignee === t.email ? null : t.email), wo.assignee === t.email ? "Nobody on it now" : `Given to ${first(t.email)}`)
              }
            >
              {first(t.email)}
            </button>
          ))}
        </div>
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
