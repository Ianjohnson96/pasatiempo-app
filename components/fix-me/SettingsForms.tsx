"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveArea, savePrefs, saveSettings, sendSummaryNow, setView } from "@/lib/maintenance/actions";
import { WEEKDAY_LONG } from "@/lib/maintenance/schedule";
import { INCLUDE_LABEL, RECIPIENTS_LABEL, type MxSettings, type SummaryFrequency, type SummaryRecipients } from "@/lib/maintenance/settings";
import { DEPARTMENT_LABEL, DEPARTMENTS, PRIORITIES, PRIORITY_LABEL, type Area, type Department, type MxRole } from "@/lib/maintenance/types";
import { usePush } from "./InstallCard";

// Settings: your own alerts (everyone), and for admins, the summary email,
// default due dates and the list of areas.

/** Admins: see and use Fix Me as Patrick's team or as a reporter does, to check it works for them. */
export function ViewAs({ current }: { current: MxRole }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const views: { v: "tech" | "reporter" | null; role: MxRole; label: string; hint: string }[] = [
    { v: null, role: "admin", label: "Yourself", hint: "As an admin" },
    { v: "tech", role: "tech", label: "A tech", hint: "Patrick's screens" },
    { v: "reporter", role: "reporter", label: "A reporter", hint: "Staff who report" },
  ];
  async function pick(v: "tech" | "reporter" | null) {
    setBusy(true);
    setError(null);
    const r = await setView(v);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push("/admin/fix-me");
    router.refresh();
  }
  return (
    <div className="fx-card">
      <h2 className="fx-card-title">See Fix Me as</h2>
      <p className="fx-hint" style={{ marginTop: 0 }}>
        Check how Fix Me looks and works for the techs or for staff who report. You get their screens and buttons, and what you do is real: a job you start
        shows you on it. A bar at the top takes you back.
      </p>
      <div className="fx-seg stack-sm" style={{ "--n": 3 } as React.CSSProperties} role="group" aria-label="See Fix Me as">
        {views.map((x) => (
          <button key={x.role} type="button" aria-pressed={current === x.role} disabled={busy} onClick={() => pick(x.v)}>
            {x.label}
            <small>{x.hint}</small>
          </button>
        ))}
      </div>
      {error && <div className="fx-notice err">{error}</div>}
    </div>
  );
}

export function MyAlerts({ vapidKey, prefs }: { vapidKey: string | null; prefs: { push: boolean; email: boolean; digest: boolean } }) {
  const push = usePush(vapidKey);
  const [p, setP] = useState(prefs);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function set(next: typeof p) {
    setP(next);
    setSaved(false);
    const r = await savePrefs(next);
    if (!r.ok) return setError(r.error);
    setSaved(true);
  }

  return (
    <div className="fx-card">
      <h2 className="fx-card-title">My alerts</h2>
      <div className="fx-toggle" style={{ cursor: "default" }}>
        <span>
          This phone
          <small>
            {push.state === "on"
              ? "Alerts are on for this device."
              : push.state === "needs-install"
                ? "Add Fix Me to your home screen first (Share → Add to Home Screen)."
                : push.state === "blocked"
                  ? "Notifications are blocked in this browser's settings."
                  : push.state === "unsupported"
                    ? "This browser can't receive alerts."
                    : "Turn on to get alerts here."}
          </small>
        </span>
        {(push.state === "on" || push.state === "off") && (
          <button
            className={`fx-btn small${push.state === "on" ? " ghost" : ""}`}
            disabled={push.busy}
            onClick={push.state === "on" ? push.turnOff : push.turnOn}
          >
            {push.state === "on" ? "Turn off" : "Turn on"}
          </button>
        )}
      </div>
      <label className="fx-toggle">
        <span>
          Phone alerts
          <small>New jobs, and updates on jobs you reported, work on or follow</small>
        </span>
        <input type="checkbox" checked={p.push} onChange={(e) => set({ ...p, push: e.target.checked })} />
      </label>
      <label className="fx-toggle">
        <span>
          Emails
          <small>Assignments, urgent reports, and when your reports are fixed</small>
        </span>
        <input type="checkbox" checked={p.email} onChange={(e) => set({ ...p, email: e.target.checked })} />
      </label>
      <label className="fx-toggle">
        <span>
          Summary email
          <small>If you&apos;re on the summary list</small>
        </span>
        <input type="checkbox" checked={p.digest} onChange={(e) => set({ ...p, digest: e.target.checked })} />
      </label>
      {push.error && (
        <p className="fx-hint" style={{ color: "var(--red)" }}>
          {push.error}
        </p>
      )}
      {error && (
        <p className="fx-hint" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}
      {saved && <p className="fx-hint">Saved.</p>}
    </div>
  );
}

export function AppSettings({ initial }: { initial: MxSettings }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const sum = s.summary;
  const setSum = (p: Partial<MxSettings["summary"]>) => setS({ ...s, summary: { ...sum, ...p } });

  async function save() {
    setBusy(true);
    setMsg(null);
    const r = await saveSettings(s);
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: "Settings saved." } : { ok: false, text: r.error });
    router.refresh();
  }

  async function sendNow() {
    setBusy(true);
    setMsg(null);
    const r = await sendSummaryNow();
    setBusy(false);
    setMsg(
      r.ok
        ? {
            ok: true,
            text: r.value.sent ? `Sent to ${r.value.sent} ${r.value.sent === 1 ? "person" : "people"}.` : "Nobody to send to yet, or email isn't set up.",
          }
        : { ok: false, text: r.error },
    );
  }

  return (
    <>
      <div className="fx-card">
        <h2 className="fx-card-title">Summary email</h2>
        <div className="fx-field">
          <span className="fx-label">How often</span>
          <div className="fx-seg" style={{ "--n": 3 } as React.CSSProperties}>
            {(["off", "daily", "weekly"] as SummaryFrequency[]).map((f) => (
              <button key={f} type="button" aria-pressed={sum.frequency === f} onClick={() => setSum({ frequency: f })}>
                {f === "off" ? "Off" : f === "daily" ? "Every morning" : "Weekly"}
              </button>
            ))}
          </div>
        </div>
        {sum.frequency === "weekly" && (
          <label className="fx-field">
            <span className="fx-label">On</span>
            <select value={sum.weekday} onChange={(e) => setSum({ weekday: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <option key={d} value={d}>
                  {WEEKDAY_LONG[d]} morning
                </option>
              ))}
            </select>
          </label>
        )}
        {sum.frequency !== "off" && (
          <>
            <label className="fx-field">
              <span className="fx-label">Sent to</span>
              <select value={sum.recipients} onChange={(e) => setSum({ recipients: e.target.value as SummaryRecipients })}>
                {(Object.keys(RECIPIENTS_LABEL) as SummaryRecipients[]).map((r) => (
                  <option key={r} value={r}>
                    {RECIPIENTS_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
            <span className="fx-label">What it includes</span>
            {(Object.keys(INCLUDE_LABEL) as (keyof typeof INCLUDE_LABEL)[]).map((k) => (
              <label key={k} className="fx-toggle">
                <span>
                  {k === "onHold" ? "Waiting too long" : INCLUDE_LABEL[k]}
                  {k === "onHold" && <small>Longer than {sum.holdDays} days, or past its expected date</small>}
                </span>
                <input type="checkbox" checked={sum.include[k]} onChange={(e) => setSum({ include: { ...sum.include, [k]: e.target.checked } })} />
              </label>
            ))}
            {sum.include.onHold && (
              <label className="fx-field" style={{ marginTop: 8 }}>
                <span className="fx-label">Call out jobs waiting longer than</span>
                <div className="fx-inline">
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={sum.holdDays}
                    onChange={(e) => setSum({ holdDays: Math.max(1, Math.min(90, Number(e.target.value) || 7)) })}
                  />
                  <span>days</span>
                </div>
              </label>
            )}
          </>
        )}
      </div>

      <div className="fx-card">
        <h2 className="fx-card-title">Default due dates</h2>
        <p className="fx-hint" style={{ marginTop: 0 }}>
          Leave these blank and a job only has a due date when the person reporting it picks one. Fill one in and a job of that urgency reported without a date
          is due that many days later.
        </p>
        <div className="fx-due-grid">
          {PRIORITIES.map((p) => (
            <label key={p} className="fx-field">
              <span className="fx-label">{PRIORITY_LABEL[p]}</span>
              <div className="fx-inline">
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={s.dueDays[p] ?? ""}
                  onChange={(e) =>
                    setS({ ...s, dueDays: { ...s.dueDays, [p]: e.target.value === "" ? null : Math.max(0, Math.min(365, Number(e.target.value))) } })
                  }
                />
                <span>{s.dueDays[p] === 0 ? "same day" : "days"}</span>
              </div>
            </label>
          ))}
        </div>
      </div>

      {msg && (
        <div className={`fx-notice ${msg.ok ? "ok" : "err"}`} style={{ marginTop: 12 }}>
          {msg.text}
        </div>
      )}
      <div className="fx-btns" style={{ marginTop: 12 }}>
        <button className="fx-btn" onClick={save} disabled={busy} style={{ flex: 1 }}>
          {busy ? "Saving…" : "Save settings"}
        </button>
        <button className="fx-btn ghost" onClick={sendNow} disabled={busy}>
          Send summary now
        </button>
      </div>
    </>
  );
}

export function AreasEditor({ areas }: { areas: Area[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [dept, setDept] = useState<Department>("clubhouse");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => ReturnType<typeof saveArea>) {
    setBusy(true);
    setError(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.refresh();
  }

  return (
    <div className="fx-card">
      <h2 className="fx-card-title">Areas</h2>
      <p className="fx-hint" style={{ marginTop: 0 }}>
        The places people pick on the report form. Hiding one keeps its old jobs.
      </p>
      {DEPARTMENTS.map((d) => (
        <div key={d}>
          <div className="fx-pick-group">{DEPARTMENT_LABEL[d]}</div>
          {areas
            .filter((a) => a.department === d)
            .map((a) => (
              <div key={a.id} className="fx-toggle" style={{ cursor: "default", opacity: a.active ? 1 : 0.55 }}>
                <span>{a.name}</span>
                <span className="fx-btns">
                  <button
                    className="fx-linkbtn"
                    disabled={busy}
                    onClick={() => {
                      const n = prompt("Rename area", a.name);
                      if (n && n.trim() && n !== a.name) run(() => saveArea({ id: a.id, name: n, department: a.department, active: a.active }));
                    }}
                  >
                    Rename
                  </button>
                  <button
                    className="fx-linkbtn"
                    disabled={busy}
                    onClick={() => run(() => saveArea({ id: a.id, name: a.name, department: a.department, active: !a.active }))}
                  >
                    {a.active ? "Hide" : "Show"}
                  </button>
                </span>
              </div>
            ))}
        </div>
      ))}
      <div className="fx-row2" style={{ marginTop: 14 }}>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New area, e.g. Halfway house"
          maxLength={80}
          aria-label="New area name"
        />
        <select value={dept} onChange={(e) => setDept(e.target.value as Department)} aria-label="Which group the new area goes in">
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>
              {DEPARTMENT_LABEL[d]}
            </option>
          ))}
        </select>
      </div>
      <button
        className="fx-btn small"
        style={{ marginTop: 10 }}
        disabled={busy || !name.trim()}
        onClick={() =>
          run(async () => {
            const r = await saveArea({ name, department: dept });
            if (r.ok) setName("");
            return r;
          })
        }
      >
        Add area
      </button>
      {error && (
        <p className="fx-hint" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}
    </div>
  );
}
