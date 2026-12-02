"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createShootout } from "@/lib/shootout/actions";
import type { Season } from "@/lib/shootout/types";

export default function NewShootout({ options }: { options: { id: string; label: string }[] }) {
  const router = useRouter();
  const [season, setSeason] = useState<Season>("summer");
  const [label, setLabel] = useState("");
  const [copyFrom, setCopyFrom] = useState(options[0]?.id ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setErr(null);
        start(async () => {
          const r = await createShootout({ season, seasonLabel: label, copyFrom: copyFrom || null });
          if (r.ok) router.push(`/admin/shootout/${r.value.id}/settings`);
          else setErr(r.error);
        });
      }}
    >
      <div className="sho-grid3">
        <div className="field">
          <label>Season</label>
          <div className="sho-segs">
            {(["summer", "winter"] as const).map((s) => (
              <button key={s} type="button" aria-pressed={season === s} onClick={() => setSeason(s)}>
                {s === "summer" ? "Summer" : "Winter"}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="ns-label">Year</label>
          <input id="ns-label" type="text" placeholder={season === "summer" ? "2027" : "2027–28"} value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        {options.length > 0 && (
          <div className="field">
            <label htmlFor="ns-copy">Copy set-up from</label>
            <select id="ns-copy" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
              <option value="">Start blank</option>
            </select>
          </div>
        )}
      </div>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "Creating…" : "Create Shootout"}
        </button>
        {err && <span className="sho-err">{err}</span>}
      </div>
    </form>
  );
}
