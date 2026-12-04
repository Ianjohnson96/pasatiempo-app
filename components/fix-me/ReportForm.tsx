"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { addComment, createWorkOrder } from "@/lib/maintenance/actions";
import { age } from "@/lib/maintenance/rules";
import { DEPARTMENT_LABEL, DEPARTMENTS, PRIORITIES, PRIORITY_HINT, PRIORITY_LABEL, type Area, type Item, type Priority, type WorkOrder } from "@/lib/maintenance/types";
import { WHEN_LABEL, whenDate, type WhenKey } from "@/lib/maintenance/when";
import PhotoPicker, { type Shot } from "./PhotoPicker";

// Report a problem. One screen: what (a photo and a line), where, how urgent,
// and when it's needed. Only "what's wrong" is required — if the form asks for
// more than a text would, people go back to texting. No assigning: the
// maintenance team is two people and they sort it out between them.
//
// Picking an area (or equipment) shows what's already open there, with "Me
// too": adding to the existing job instead of reporting it twice.

export default function ReportForm({
  areas,
  items,
  open,
  today,
  presetItem,
  presetArea,
}: {
  areas: Area[];
  items: Item[];
  open: WorkOrder[];
  today: string;
  presetItem?: string;
  presetArea?: string;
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
  const [when, setWhen] = useState<WhenKey>("none");
  const [pickedDate, setPickedDate] = useState("");
  const [timingNote, setTimingNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metoo, setMetoo] = useState<string | null>(null);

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
    router.push(`/admin/fix-me/wo/${wo.number}?metoo=1`);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="fx-card">
        <PhotoPicker shots={shots} onChange={setShots} big />
      </div>

      <div className="fx-card">
        <label className="fx-field">
          <span className="fx-label">What&apos;s wrong?</span>
          <input
            id="fx-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ice machine leaking under the counter"
            maxLength={140}
            autoComplete="off"
            enterKeyHint="next"
          />
        </label>
        <label className="fx-field">
          <span className="fx-label">
            More detail <span className="opt">optional</span>
          </span>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} placeholder="When it started, what you tried, anything the team should know." rows={3} />
        </label>
      </div>

      <div className="fx-card">
        <span className="fx-label">Where?</span>
        {DEPARTMENTS.map((d) => {
          const list = areas.filter((a) => a.department === d);
          if (!list.length) return null;
          return (
            <div key={d}>
              <div className="fx-pick-group">{DEPARTMENT_LABEL[d]}</div>
              <div className="fx-pick" role="group" aria-label={DEPARTMENT_LABEL[d]}>
                {list.map((a) => (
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
                ))}
              </div>
            </div>
          );
        })}
        <div className="fx-row2" style={{ marginTop: 14 }}>
          <label className="fx-field">
            <span className="fx-label">
              Equipment <span className="opt">optional</span>
            </span>
            <select value={itemId} onChange={(e) => pickItem(e.target.value)}>
              <option value="">{areaItems.length ? "Pick equipment…" : areaId ? "No equipment listed here" : "Pick an area first, or choose…"}</option>
              {(areaId ? areaItems : items).map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                  {i.tag ? ` (${i.tag})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="fx-field">
            <span className="fx-label">
              Exactly where <span className="opt">optional</span>
            </span>
            <input type="text" value={spot} onChange={(e) => setSpot(e.target.value)} placeholder="Back corner, by the walk-in" maxLength={200} />
          </label>
        </div>

        {dupes.length > 0 && (
          <div className="fx-dupes">
            <h3>Already reported here?</h3>
            <p className="fx-hint" style={{ margin: "0 0 6px" }}>
              If it&apos;s one of these, tap Me too. Your note and photos are added to that job instead.
            </p>
            {dupes.map((w) => (
              <div key={w.id} className="fx-dupe">
                <span className="t">
                  <Link href={`/admin/fix-me/wo/${w.number}`}>{w.title}</Link>
                  <small>
                    #{w.number} · reported {age(w.createdAt)} ago
                  </small>
                </span>
                <button type="button" className="fx-btn ghost small" onClick={() => meToo(w)} disabled={busy}>
                  Me too
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="fx-card">
        <span className="fx-label">How urgent?</span>
        <div className="fx-seg stack-sm" style={{ "--n": 4 } as React.CSSProperties} role="group" aria-label="Priority">
          {PRIORITIES.map((p) => (
            <button key={p} type="button" className={p === "urgent" ? "urgent" : undefined} aria-pressed={priority === p} onClick={() => setPriority(p)}>
              {PRIORITY_LABEL[p]}
              <small>{PRIORITY_HINT[p]}</small>
            </button>
          ))}
        </div>
        {priority === "urgent" && (
          <p className="fx-hint" style={{ color: "var(--red)", marginTop: 8 }}>
            Urgent alerts the whole team right away, day or night. If anyone could get hurt, also call the manager on duty.
          </p>
        )}
      </div>

      <div className="fx-card">
        <span className="fx-label">
          When do you need it? <span className="opt">optional</span>
        </span>
        <div className="fx-pick" role="group" aria-label="Needed by">
          {(Object.keys(WHEN_LABEL) as WhenKey[]).map((k) => (
            <button key={k} type="button" aria-pressed={when === k} onClick={() => setWhen(k)}>
              {WHEN_LABEL[k]}
            </button>
          ))}
        </div>
        {when === "date" && (
          <label className="fx-field" style={{ marginTop: 10 }}>
            <span className="fx-label">Needed by</span>
            <input type="date" min={today} value={pickedDate} onChange={(e) => setPickedDate(e.target.value)} />
          </label>
        )}
        {when === "none" && <p className="fx-hint" style={{ margin: "8px 0 0" }}>The team works to the usual target for how urgent it is.</p>}
        <label className="fx-field" style={{ marginTop: 12 }}>
          <span className="fx-label">
            Best time to work on it <span className="opt">optional</span>
          </span>
          <input type="text" value={timingNote} onChange={(e) => setTimingNote(e.target.value)} maxLength={200} placeholder="Before 10am, the dining room fills up at lunch" />
        </label>
      </div>

      {error && (
        <div className="fx-notice err" role="alert" style={{ marginTop: 12 }}>
          {error}
        </div>
      )}
      {metoo && <div className="fx-notice ok">Added to &ldquo;{metoo}&rdquo;.</div>}

      <div className="fx-actionbar">
        <button type="submit" className="fx-btn block" disabled={busy}>
          {busy ? "Sending…" : "Send to maintenance"}
        </button>
      </div>
    </form>
  );
}
