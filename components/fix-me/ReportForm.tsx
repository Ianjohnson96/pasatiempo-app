"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { addComment, createWorkOrder } from "@/lib/maintenance/actions";
import { age } from "@/lib/maintenance/rules";
import {
  DEPARTMENT_LABEL,
  DEPARTMENTS,
  PRIORITIES,
  PRIORITY_HINT,
  PRIORITY_LABEL,
  type Area,
  type Item,
  type Priority,
  type WorkOrder,
} from "@/lib/maintenance/types";
import { WHEN_LABEL, whenDate, type WhenKey } from "@/lib/maintenance/when";
import PhotoPicker, { type Shot } from "./PhotoPicker";

// Report a problem. One screen: what (a photo and a line), where, how urgent,
// and when it's needed. Only "what's wrong" is required — if the form asks for
// more than a text would, people go back to texting. No assigning: the
// maintenance team is two people and they sort it out between them.
//
// Picking an area (or equipment) shows what's already open there, with "Me
// too": adding to the existing job instead of reporting it twice.
//
// Made for a phone in one hand: the areas you report from most come first,
// an area's equipment shows as chips, and what you've typed survives the
// phone going back in your pocket (kept on this device until it's sent).

const DRAFT_KEY = "fx-report-draft";
const RECENT_KEY = "fx-recent-areas";
type Draft = { title: string; details: string; areaId: string; itemId: string; spot: string; priority: Priority; timingNote: string };

function readJson<T>(store: Storage | undefined, key: string): T | null {
  try {
    const raw = store?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export default function ReportForm({
  areas,
  items,
  open,
  today,
  presetItem,
  presetArea,
  presetDue,
  plan = false,
}: {
  areas: Area[];
  items: Item[];
  open: WorkOrder[];
  today: string;
  presetItem?: string;
  presetArea?: string;
  /** From the Planner: the day the job is for. */
  presetDue?: string;
  /** The team planning a job ahead from the Planner, not reporting a problem. */
  plan?: boolean;
}) {
  const router = useRouter();
  const preItem = items.find((i) => i.id === presetItem);
  const [shots, setShots] = useState<Shot[]>([]);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [areaId, setAreaId] = useState(preItem?.areaId ?? presetArea ?? "");
  const [itemId, setItemId] = useState(preItem?.id ?? "");
  const [spot, setSpot] = useState("");
  const [priority, setPriority] = useState<Priority>("normal");
  const [when, setWhen] = useState<WhenKey>(plan || presetDue ? "date" : "none");
  const [pickedDate, setPickedDate] = useState(presetDue ?? "");
  const [timingNote, setTimingNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metoo, setMetoo] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [restored, setRestored] = useState(false);
  const loaded = useRef(false);

  // Pick up a half-written report, and the areas this person reports from.
  useEffect(() => {
    const d = readJson<Draft>(window.localStorage, DRAFT_KEY);
    const r = readJson<string[]>(window.localStorage, RECENT_KEY);
    /* eslint-disable react-hooks/set-state-in-effect -- reading this device's storage once, after hydration */
    if (r) setRecent(r.filter((id) => areas.some((a) => a.id === id)).slice(0, 3));
    if (d && !presetItem && !presetArea && !plan && !presetDue && (d.title || d.details)) {
      setTitle(d.title);
      setDetails(d.details);
      setAreaId(d.areaId);
      setItemId(d.itemId);
      setSpot(d.spot);
      setPriority(d.priority);
      setTimingNote(d.timingNote);
      setRestored(true);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    loaded.current = true;
  }, [areas, presetItem, presetArea, plan, presetDue]);

  useEffect(() => {
    if (!loaded.current) return;
    const d: Draft = { title, details, areaId, itemId, spot, priority, timingNote };
    try {
      if (title || details) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
      else window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      // private browsing: no draft, no harm
    }
  }, [title, details, areaId, itemId, spot, priority, timingNote]);

  function forget(sentArea: string) {
    try {
      window.localStorage.removeItem(DRAFT_KEY);
      if (sentArea) window.localStorage.setItem(RECENT_KEY, JSON.stringify([sentArea, ...recent.filter((id) => id !== sentArea)].slice(0, 3)));
    } catch {
      // ignore
    }
  }

  function clearDraft() {
    setTitle("");
    setDetails("");
    setAreaId("");
    setItemId("");
    setSpot("");
    setPriority("normal");
    setTimingNote("");
    setRestored(false);
  }

  const areaItems = useMemo(() => items.filter((i) => !areaId || i.areaId === areaId), [items, areaId]);
  const dupes = useMemo(
    () => (itemId ? open.filter((w) => w.itemId === itemId) : areaId ? open.filter((w) => w.areaId === areaId) : []).slice(0, 4),
    [open, areaId, itemId],
  );

  function pickItem(id: string) {
    setItemId(id);
    const it = items.find((i) => i.id === id);
    if (it?.areaId) setAreaId(it.areaId);
  }

  async function send() {
    if (!title.trim()) {
      setError("Say what's wrong in a few words.");
      document.getElementById("fx-title")?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("title", title);
    fd.set("details", details);
    fd.set("areaId", areaId);
    fd.set("itemId", itemId);
    fd.set("spot", spot);
    fd.set("priority", priority);
    fd.set("dueOn", (when === "date" ? pickedDate : whenDate(when, today)) ?? "");
    fd.set("timingNote", timingNote);
    for (const s of shots) fd.append("photos", s.file);
    const res = await createWorkOrder(fd);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    forget(areaId);
    router.push(`/admin/fix-me/wo/${res.value.number}?sent=1`);
  }

  async function meToo(wo: WorkOrder) {
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("id", wo.id);
    fd.set("body", title.trim() || details.trim() ? `Me too: ${[title.trim(), details.trim()].filter(Boolean).join(". ")}` : "Me too: still a problem.");
    for (const s of shots) fd.append("photos", s.file);
    const res = await addComment(fd);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setMetoo(wo.title);
    forget(wo.areaId ?? "");
    router.push(`/admin/fix-me/wo/${wo.number}?metoo=1`);
  }

  const area = areas.find((a) => a.id === areaId);
  const recentAreas = recent.map((id) => areas.find((a) => a.id === id)).filter(Boolean) as Area[];
  const chipItems = areaId && areaItems.length > 0 && areaItems.length <= 12;
  const areaChip = (a: Area) => (
    <button
      key={a.id}
      type="button"
      aria-pressed={areaId === a.id}
      onClick={() => {
        setAreaId(areaId === a.id ? "" : a.id);
        if (itemId && items.find((i) => i.id === itemId)?.areaId !== a.id) setItemId("");
      }}
    >
      {a.name}
    </button>
  );
  const sendsTo = [area?.name, priority === "urgent" ? "urgent" : priority === "high" ? "high" : null].filter(Boolean).join(", ");

  return (
    <form
      className="fx-report"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {restored && (
        <div className="fx-notice ok fx-restored">
          <span>Picked up where you left off.</span>
          <button type="button" className="fx-linkbtn" onClick={clearDraft}>
            Start over
          </button>
        </div>
      )}

      <section className="fx-rsec" aria-labelledby="fx-r-what">
        <h2 id="fx-r-what">{plan ? "What needs doing?" : "What\u2019s wrong?"}</h2>
        <label className="fx-field">
          <span className="sr">{plan ? "What needs doing, in a few words" : "What\u2019s wrong, in a few words"}</span>
          <input
            id="fx-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={plan ? "Service the walk-in cooler compressor" : "Ice machine leaking under the counter"}
            maxLength={140}
            autoComplete="off"
            enterKeyHint="next"
            className="fx-big-input"
          />
        </label>
        <PhotoPicker shots={shots} onChange={setShots} big />
        <label className="fx-field" style={{ marginTop: 14 }}>
          <span className="fx-label">
            More detail <span className="opt">optional</span>
          </span>
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="When it started, what you tried, anything the team should know."
            rows={2}
          />
        </label>
      </section>

      <section className="fx-rsec" aria-labelledby="fx-r-where">
        <h2 id="fx-r-where">Where?</h2>
        {recentAreas.length > 0 && (
          <>
            <div className="fx-pick-group">Your usual spots</div>
            <div className="fx-pick" role="group" aria-label="Your usual spots">
              {recentAreas.map(areaChip)}
            </div>
          </>
        )}
        {DEPARTMENTS.map((d) => {
          const list = areas.filter((a) => a.department === d && !recent.includes(a.id));
          if (!list.length) return null;
          return (
            <div key={d}>
              <div className="fx-pick-group">{DEPARTMENT_LABEL[d]}</div>
              <div className="fx-pick" role="group" aria-label={DEPARTMENT_LABEL[d]}>
                {list.map(areaChip)}
              </div>
            </div>
          );
        })}

        {chipItems ? (
          <div className="fx-field" style={{ marginTop: 16 }}>
            <span className="fx-label">
              Which equipment? <span className="opt">optional</span>
            </span>
            <div className="fx-pick sub" role="group" aria-label={`Equipment in ${area?.name ?? "this area"}`}>
              {areaItems.map((i) => (
                <button key={i.id} type="button" aria-pressed={itemId === i.id} onClick={() => setItemId(itemId === i.id ? "" : i.id)}>
                  {i.name}
                  {i.tag ? ` ${i.tag}` : ""}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <label className="fx-field" style={{ marginTop: 16 }}>
            <span className="fx-label">
              Equipment <span className="opt">optional</span>
            </span>
            <select value={itemId} onChange={(e) => pickItem(e.target.value)}>
              <option value="">{areaId ? "No equipment listed here" : "Pick an area, or choose equipment…"}</option>
              {(areaId ? areaItems : items).map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                  {i.tag ? ` (${i.tag})` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="fx-field">
          <span className="fx-label">
            Exactly where <span className="opt">optional</span>
          </span>
          <input type="text" value={spot} onChange={(e) => setSpot(e.target.value)} placeholder="Back corner, by the walk-in" maxLength={200} />
        </label>

        {dupes.length > 0 && (
          <div className="fx-dupes">
            <h3>Already reported{area ? ` in ${area.name}` : ""}?</h3>
            <p className="fx-hint" style={{ margin: "0 0 6px" }}>
              If it&apos;s one of these, tap Me too. Your note and photos go on that job instead of a new one.
            </p>
            {dupes.map((w) => (
              <div key={w.id} className="fx-dupe">
                <span className="t">
                  <Link href={`/admin/fix-me/wo/${w.number}`}>{w.title}</Link>
                  <small>
                    {w.number}, reported {age(w.createdAt)} ago
                  </small>
                </span>
                <button type="button" className="fx-btn ghost small" onClick={() => meToo(w)} disabled={busy}>
                  Me too
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="fx-rsec" aria-labelledby="fx-r-urgent">
        <h2 id="fx-r-urgent">How urgent?</h2>
        <div className="fx-seg stack-sm" style={{ "--n": 4 } as React.CSSProperties} role="group" aria-labelledby="fx-r-urgent">
          {PRIORITIES.map((p) => (
            <button key={p} type="button" className={p === "urgent" ? "urgent" : undefined} aria-pressed={priority === p} onClick={() => setPriority(p)}>
              {PRIORITY_LABEL[p]}
              <small>{PRIORITY_HINT[p]}</small>
            </button>
          ))}
        </div>
        {priority === "urgent" && (
          <p className="fx-hint" style={{ color: "var(--red)", marginTop: 8 }}>
            Urgent alerts the whole team right away, by phone and email. If anyone could get hurt, also call the manager on duty.
          </p>
        )}
      </section>

      <section className="fx-rsec" aria-labelledby="fx-r-when">
        <h2 id="fx-r-when">
          {plan ? "Which day?" : "When?"} <span className="opt">optional</span>
        </h2>
        <div className="fx-pick" role="group" aria-label="Needed by">
          {(Object.keys(WHEN_LABEL) as WhenKey[]).map((k) => (
            <button key={k} type="button" aria-pressed={when === k} onClick={() => setWhen(k)}>
              {WHEN_LABEL[k]}
            </button>
          ))}
        </div>
        {when === "date" && (
          <label className="fx-field" style={{ marginTop: 10 }}>
            <span className="fx-label">{plan ? "Due on" : "Needed by"}</span>
            <input type="date" min={today} value={pickedDate} onChange={(e) => setPickedDate(e.target.value)} />
          </label>
        )}
        {when === "none" && (
          <p className="fx-hint" style={{ margin: "8px 0 0" }}>
            No due date. The team takes it in queue order; urgent jobs go to the front.
          </p>
        )}
        <label className="fx-field" style={{ marginTop: 14 }}>
          <span className="fx-label">
            Best time to work on it <span className="opt">optional</span>
          </span>
          <input
            type="text"
            value={timingNote}
            onChange={(e) => setTimingNote(e.target.value)}
            maxLength={200}
            placeholder="Before 10am, the dining room fills up at lunch"
          />
        </label>
      </section>

      {error && (
        <div className="fx-notice err" role="alert" style={{ marginTop: 12 }}>
          {error}
        </div>
      )}
      {metoo && <div className="fx-notice ok">Added to &ldquo;{metoo}&rdquo;.</div>}

      <div className="fx-actionbar fx-sendbar">
        <button type="submit" className={`fx-btn block big${priority === "urgent" ? " urgent" : ""}`} disabled={busy}>
          {busy ? "Sending…" : priority === "urgent" ? "Send as urgent" : plan ? "Add to the plan" : "Send to maintenance"}
        </button>
        {sendsTo && !busy && (
          <p className="fx-sendbar-note">
            {sendsTo.charAt(0).toUpperCase() + sendsTo.slice(1)}
            {shots.length ? `, ${shots.length} ${shots.length === 1 ? "photo" : "photos"}` : ""}
          </p>
        )}
      </div>
    </form>
  );
}
