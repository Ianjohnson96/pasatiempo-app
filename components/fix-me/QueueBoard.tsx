"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { moveInQueue, setStatus } from "@/lib/maintenance/actions";
import type { QueueMove } from "@/lib/maintenance/queue";
import type { MxPerson, WorkOrder } from "@/lib/maintenance/types";
import { JobRow } from "./bits";
import Icon from "./Icon";

/**
 * One tap from the team's home: Start the job that's next up, or Done on one
 * being worked on. Done asks for a second tap (a pocket tap shouldn't close a
 * job and email the reporter); the job page has the full Mark done with a
 * note and an after photo.
 */
export function QuickStep({ wo }: { wo: Pick<WorkOrder, "id" | "number" | "status" | "title"> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const to = wo.status === "in_progress" ? "done" : "in_progress";
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  const go = () => {
    if (to === "done" && !armed) return setArmed(true);
    setError(null);
    start(async () => {
      const r = await setStatus(wo.id, to);
      setArmed(false);
      if (!r.ok) return setError(r.error);
      router.refresh();
    });
  };
  const label = pending ? "…" : to === "in_progress" ? "Start" : armed ? "Sure?" : "Done";
  return (
    <span className={`fx-qbtns wide fx-quick${armed ? " armed" : ""}`}>
      <button
        type="button"
        disabled={pending}
        onClick={go}
        aria-label={`${to === "in_progress" ? "Start" : armed ? "Confirm done:" : "Mark done:"} job ${wo.number}, ${wo.title}`}
      >
        {label}
      </button>
      {error && (
        <span className="sr" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

// The team's home: "Up next" in the order Patrick has set, and "New, not in
// the queue" with one tap to queue it. The techs tap Reorder to get the up
// and down buttons (kept out of the way the rest of the time); admins and
// reporters see the same order read-only.

export default function QueueBoard({
  line,
  inbox,
  people,
  today,
  canQueue,
  canWork = false,
  hideFirst = false,
}: {
  line: WorkOrder[];
  /** The first in line is already on the day band's sign; shown again only while reordering. */
  hideFirst?: boolean;
  inbox: WorkOrder[];
  people: MxPerson[];
  today: string;
  canQueue: boolean;
  /** Patrick and his assistant: Start on the job that's next up. */
  canWork?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [ordering, setOrdering] = useState(false);
  const canReorder = canQueue && line.length > 1;
  const move = (id: string, m: QueueMove) => {
    setError(null);
    start(async () => {
      const r = await moveInQueue(id, m);
      if (!r.ok) return setError(r.error);
      router.refresh();
    });
  };

  return (
    <>
      <h2 className="fx-h2">
        Up next <span className="count">{line.length}</span>
        {canReorder && (
          <button type="button" className="fx-linkbtn more" aria-pressed={ordering} onClick={() => setOrdering((o) => !o)}>
            {ordering ? "Done reordering" : "Reorder"}
          </button>
        )}
      </h2>
      {line.length ? (
        <ol className={`fx-list fx-queue${ordering ? " ordering" : ""}`} aria-busy={pending}>
          {line.map((w, i) =>
            hideFirst && i === 0 && !ordering ? null : (
              <li key={w.id} className="fx-qitem">
                <JobRow wo={w} people={people} today={today} />
                {canWork && i === 0 && !ordering && <QuickStep wo={w} />}
                {canReorder && ordering && (
                  <span className="fx-qbtns">
                    <button type="button" disabled={pending || i === 0} onClick={() => move(w.id, "up")} aria-label={`Move job ${w.number} up`}>
                      <span className="up">
                        <Icon name="chevron" />
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={pending || i === line.length - 1}
                      onClick={() => move(w.id, "down")}
                      aria-label={`Move job ${w.number} down`}
                    >
                      <span className="down">
                        <Icon name="chevron" />
                      </span>
                    </button>
                  </span>
                )}
              </li>
            ),
          )}
        </ol>
      ) : (
        <p className="fx-qempty">
          {canQueue ? "Nothing queued. Tap Queue it on a new job below to set the order you'll take them in." : "The team hasn't queued anything yet."}
        </p>
      )}

      {inbox.length > 0 && (
        <>
          <h2 className="fx-h2">
            New, not in the queue <span className="count">{inbox.length}</span>
          </h2>
          <div className="fx-list">
            {inbox.map((w) => (
              <div key={w.id} className="fx-qitem">
                <JobRow wo={w} people={people} today={today} />
                {canQueue && (
                  <span className="fx-qbtns wide">
                    <button type="button" disabled={pending} onClick={() => move(w.id, "add")} aria-label={`Queue job ${w.number}, ${w.title}`}>
                      Queue it
                    </button>
                  </span>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {error && (
        <div className="fx-notice err" role="alert">
          {error}
        </div>
      )}
    </>
  );
}
