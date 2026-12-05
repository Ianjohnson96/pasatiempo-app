"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { moveInQueue } from "@/lib/maintenance/actions";
import type { QueueMove } from "@/lib/maintenance/queue";
import type { MxPerson, WorkOrder } from "@/lib/maintenance/types";
import { JobRow } from "./bits";
import Icon from "./Icon";

// The team's home: "Up next" in the order Patrick has set, with buttons to
// move a job up or down, and "New, not in the queue" with one tap to queue
// it. The techs reorder; admins and reporters see the same order read-only.

export default function QueueBoard({
  line,
  inbox,
  people,
  today,
  canQueue,
}: {
  line: WorkOrder[];
  inbox: WorkOrder[];
  people: MxPerson[];
  today: string;
  canQueue: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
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
      </h2>
      {line.length ? (
        <ol className="fx-list fx-queue" aria-busy={pending}>
          {line.map((w, i) => (
            <li key={w.id} className="fx-qitem">
              <JobRow wo={w} people={people} today={today} />
              {canQueue && (
                <span className="fx-qbtns">
                  <button type="button" disabled={pending || i === 0} onClick={() => move(w.id, "up")} aria-label={`Move job ${w.number} up`}>
                    <span className="up">
                      <Icon name="chevron" />
                    </span>
                  </button>
                  <button type="button" disabled={pending || i === line.length - 1} onClick={() => move(w.id, "down")} aria-label={`Move job ${w.number} down`}>
                    <span className="down">
                      <Icon name="chevron" />
                    </span>
                  </button>
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="fx-qempty">{canQueue ? "Nothing queued. Tap Queue it on a new job below to set the order you'll take them in." : "The team hasn't queued anything yet."}</p>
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
                    <button type="button" disabled={pending} onClick={() => move(w.id, "add")}>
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
