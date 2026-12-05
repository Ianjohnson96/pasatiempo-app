"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { runScheduleNow, skipNextDate } from "@/lib/maintenance/actions";

// On a recurring job's next date in the Planner: make its job now (the
// vendor can come early) or skip this one (the course is closed that week).
// Later dates can't be acted on: they follow from the next one.

export default function PlanActions({ id, title, dateLabel }: { id: string; title: string; dateLabel: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const run = (fn: () => Promise<{ ok: true; value: unknown } | { ok: false; error: string }>, done: (v: unknown) => string) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setMsg({ ok: true, text: done(r.value) });
      router.refresh();
    });

  return (
    <div className="fx-plan-acts">
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => runScheduleNow(id), (v) => ((v as { number: number | null }).number ? `Made job #${(v as { number: number }).number}.` : "It already has its job."))}
        aria-label={`Make the ${dateLabel} job for ${title} now`}
      >
        Make it now
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => confirm(`Skip ${title} on ${dateLabel}? No job is made for that date.`) && run(() => skipNextDate(id), () => `Skipped ${dateLabel}.`)}
        aria-label={`Skip ${title} on ${dateLabel}`}
      >
        Skip this one
      </button>
      {msg && (
        <span className={msg.ok ? "ok" : "err"} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </span>
      )}
    </div>
  );
}
