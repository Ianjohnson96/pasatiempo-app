"use client";

import { useState, useTransition } from "react";
import { setCaddieEnabled } from "@/lib/hub/actions";

// Super admin: switch the Caddie Program off (pages show "not available", the
// hub tile and the daily job stop) or bring it back.
export default function CaddieSwitch({ enabled }: { enabled: boolean }) {
  const [on, setOn] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function flip() {
    const next = !on;
    if (!next && !confirm("Switch the Caddie Program off? Its pages will show 'not available' until you switch it back on.")) return;
    start(async () => {
      const r = await setCaddieEnabled(next);
      if (r.ok) {
        setOn(next);
        setError(null);
      } else setError(r.error);
    });
  }
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
      <button type="button" className={"btn small " + (on ? "secondary" : "danger")} onClick={flip} disabled={pending} aria-pressed={on}>
        {pending ? "Saving…" : on ? "Caddie Program: on" : "Caddie Program: off"}
      </button>
      {error && <span style={{ color: "var(--danger)", fontSize: 12 }}>{error}</span>}
    </span>
  );
}
