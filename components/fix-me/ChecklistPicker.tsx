"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { addChecklist } from "@/lib/maintenance/actions";
import { CHECKLIST, GROUPS, type Group } from "@/lib/maintenance/checklist";
import { DEPARTMENT_LABEL, DEPARTMENTS, type Area, type MxPerson } from "@/lib/maintenance/types";

// Tick the upkeep that applies, check where each happens, pick who does them
// and when they start, and every ticked task becomes a recurring job. Tasks
// that are already recurring jobs are shown but can't be ticked again.

export default function ChecklistPicker({
  areas,
  suggested,
  existing,
  techs,
  defaultStart,
}: {
  areas: Area[];
  /** Task key → the area its words matched, worked out on the server. */
  suggested: Record<string, string | null>;
  /** Lower-cased titles of the recurring jobs already set up. */
  existing: string[];
  techs: MxPerson[];
  defaultStart: string;
}) {
  const router = useRouter();
  const have = useMemo(() => new Set(existing), [existing]);
  const done = (title: string) => have.has(title.toLowerCase());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [where, setWhere] = useState<Record<string, string | null>>(suggested);
  const [start, setStart] = useState(defaultStart);
  const [assignee, setAssignee] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (k: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const groupKeys = (g: Group) => CHECKLIST.filter((t) => t.group === g && !done(t.title)).map((t) => t.key);
  const allOn = (g: Group) => groupKeys(g).length > 0 && groupKeys(g).every((k) => picked.has(k));
  const toggleGroup = (g: Group) =>
    setPicked((p) => {
      const n = new Set(p);
      const on = allOn(g);
      for (const k of groupKeys(g)) {
        if (on) n.delete(k);
        else n.add(k);
      }
      return n;
    });

  async function submit() {
    setBusy(true);
    setError(null);
    const r = await addChecklist({ keys: [...picked], startOn: start, assignee: assignee || null, areas: where });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push(`/admin/fix-me/recurring?added=${r.value.added}`);
    router.refresh();
  }

  return (
    <div className="fx-checklist">
      <div className="fx-card">
        <div className="fx-row2">
          <label className="fx-field">
            <span className="fx-label">Start from</span>
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
            <span className="fx-hint">Spread out from here: weekly jobs across the working week, the rest a couple of days apart.</span>
          </label>
          <label className="fx-field">
            <span className="fx-label">Who does them</span>
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">Whoever&apos;s free</option>
              {techs.map((t) => (
                <option key={t.email} value={t.email}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {GROUPS.map((g) => {
        const tasks = CHECKLIST.filter((t) => t.group === g.key);
        const open = groupKeys(g.key).length;
        return (
          <section key={g.key} className="fx-cl-group">
            <h2 className="fx-day-h">
              {g.label} <span className="count">{tasks.length}</span>
              {open > 0 && (
                <button type="button" className="fx-linkbtn fx-cl-all" onClick={() => toggleGroup(g.key)}>
                  {allOn(g.key) ? "Untick all" : "Tick all"}
                </button>
              )}
            </h2>
            <ul className="fx-cl-list">
              {tasks.map((t) => {
                const already = done(t.title);
                const on = picked.has(t.key);
                return (
                  <li key={t.key} className={`fx-cl-item${on ? " on" : ""}${already ? " done" : ""}`}>
                    <label className="fx-cl-main">
                      <input type="checkbox" checked={on} disabled={already} onChange={() => toggle(t.key)} />
                      <span className="txt">
                        <span className="t">{t.title}</span>
                        <span className="d">
                          {t.details}
                          {t.vendor && <span className="fx-cl-vendor"> Usually an outside company.</span>}
                        </span>
                        {already && <span className="fx-cl-have">Already a recurring job</span>}
                      </span>
                    </label>
                    {on && (
                      <label className="fx-cl-where">
                        <span className="sr">Where: {t.title}</span>
                        <select value={where[t.key] ?? ""} onChange={(e) => setWhere((w) => ({ ...w, [t.key]: e.target.value || null }))}>
                          <option value="">No area</option>
                          {DEPARTMENTS.map((d) => (
                            <optgroup key={d} label={DEPARTMENT_LABEL[d]}>
                              {areas
                                .filter((a) => a.department === d)
                                .map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.name}
                                  </option>
                                ))}
                            </optgroup>
                          ))}
                        </select>
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {error && (
        <div className="fx-notice err" role="alert">
          {error}
        </div>
      )}
      <div className="fx-actionbar">
        <div className="fx-btns">
          <button type="button" className="fx-btn" style={{ flex: 1 }} disabled={busy || picked.size === 0} onClick={submit}>
            {busy ? "Adding…" : picked.size ? `Add ${picked.size} recurring ${picked.size === 1 ? "job" : "jobs"}` : "Tick the tasks that apply"}
          </button>
        </div>
      </div>
    </div>
  );
}
