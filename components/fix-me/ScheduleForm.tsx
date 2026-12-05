"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { deleteSchedule, runScheduleNow, saveSchedule, setScheduleActive, skipNextDate } from "@/lib/maintenance/actions";
import { addDays, describeRule, MONTH_SHORT, nextOccurrence, PRESETS, WEEKDAY_LONG, WEEKDAY_SHORT, type Freq, type RepeatRule } from "@/lib/maintenance/schedule";
import { DEPARTMENT_LABEL, DEPARTMENTS, PRIORITIES, PRIORITY_LABEL, type Area, type Item, type MxPerson, type Priority, type Schedule } from "@/lib/maintenance/types";

// A recurring job and its repeat rule. Quick picks cover most upkeep ("every 2
// weeks" for the septic, "every 3 months" for filters); the builder below
// handles the rest: chosen weekdays, a day of the month or "the 2nd Tuesday",
// once a year on a date, a season, and whether the next one counts from the
// calendar or from when the last one was done. The rule is read back in plain
// words with the next few dates, so it's obvious what will happen.

const FREQ_WORD: Record<Freq, [string, string]> = { day: ["day", "days"], week: ["week", "weeks"], month: ["month", "months"], year: ["year", "years"] };
const ORDINALS: [number, string][] = [
  [1, "1st"],
  [2, "2nd"],
  [3, "3rd"],
  [4, "4th"],
  [-1, "last"],
];

// Common club upkeep, to start a new recurring job from. Each fills in the
// name and how often; everything stays editable.
const STARTERS: { title: string; rule: RepeatRule }[] = [
  { title: "Pump the septic tank", rule: { freq: "week", every: 2, basis: "calendar" } },
  { title: "Top up cart battery water", rule: { freq: "week", every: 1, basis: "calendar" } },
  { title: "Clean the grease trap", rule: { freq: "month", every: 1, monthMode: "day", basis: "calendar" } },
  { title: "Check the fire extinguishers", rule: { freq: "month", every: 1, monthMode: "day", basis: "calendar" } },
  { title: "Change the HVAC filters", rule: { freq: "month", every: 3, basis: "completion" } },
  { title: "Change the ice machine filter", rule: { freq: "month", every: 6, monthMode: "day", basis: "calendar" } },
  { title: "Test the backflow preventers", rule: { freq: "year", every: 1, monthMode: "day", basis: "calendar" } },
];

function shortDay(d: string) {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

function nth(d: number): string {
  if (d % 100 >= 11 && d % 100 <= 13) return `${d}th`;
  return `${d}${["th", "st", "nd", "rd"][d % 10] ?? "th"}`;
}

export default function ScheduleForm({
  schedule,
  areas,
  items,
  techs,
  today,
}: {
  schedule?: Schedule;
  areas: Area[];
  items: Item[];
  /** Patrick and his assistant: who a recurring job can go to. */
  techs: MxPerson[];
  today: string;
}) {
  const router = useRouter();
  const [assignee, setAssignee] = useState(schedule?.assignee ?? "");
  const [title, setTitle] = useState(schedule?.title ?? "");
  const [details, setDetails] = useState(schedule?.details ?? "");
  const [areaId, setAreaId] = useState(schedule?.areaId ?? "");
  const [itemId, setItemId] = useState(schedule?.itemId ?? "");
  const [priority, setPriority] = useState<Priority>(schedule?.priority ?? "normal");
  const [startOn, setStartOn] = useState(schedule?.nextDueOn ?? schedule?.startOn ?? today);
  const [leadDays, setLeadDays] = useState(schedule?.leadDays ?? 0);
  const [rule, setRule] = useState<RepeatRule>(schedule?.rule ?? { freq: "week", every: 2, basis: "calendar" });
  const [seasonal, setSeasonal] = useState(!!schedule?.rule.months?.length);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const patch = (p: Partial<RepeatRule>) => setRule((r) => ({ ...r, ...p }));
  const startWeekday = new Date(`${startOn}T12:00:00Z`).getUTCDay();
  const startDay = Number(startOn.slice(8));
  const effective: RepeatRule = useMemo(() => ({ ...rule, months: seasonal ? rule.months : [] }), [rule, seasonal]);

  // Keep an existing schedule's original anchor while its next date is
  // unchanged, so "every other week" stays in step with what's already run.
  const anchor = schedule && schedule.nextDueOn === startOn ? schedule.startOn : startOn;
  const preview = useMemo(() => {
    const out: string[] = [];
    let d = addDays(startOn, -1);
    for (let i = 0; i < 4; i++) {
      const n = nextOccurrence(effective, anchor, d);
      if (!n) break;
      out.push(n);
      d = n;
      if (effective.basis === "completion") break;
    }
    return out;
  }, [effective, anchor, startOn]);

  async function save() {
    setBusy(true);
    setError(null);
    const res = await saveSchedule({
      id: schedule?.id,
      title,
      details,
      areaId: areaId || null,
      itemId: itemId || null,
      priority,
      assignee: assignee || null, // none: whichever of the techs is free
      rule: effective,
      startOn: anchor,
      leadDays,
    });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    router.push("/admin/fix-me/recurring");
    router.refresh();
  }

  async function act(fn: () => Promise<{ ok: boolean; error?: string }>, done: string, back = false) {
    setBusy(true);
    setError(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return setError((r as { error: string }).error);
    setNote(done);
    if (back) router.push("/admin/fix-me/recurring");
    router.refresh();
  }

  const toggleIn = (list: number[] | undefined, v: number) => {
    const s = new Set(list ?? []);
    if (s.has(v)) s.delete(v);
    else s.add(v);
    return [...s].sort((a, b) => a - b);
  };

  return (
    <>
      {!schedule && (
        <div className="fx-starters">
          <span className="fx-label">Start from a common one</span>
          <div className="fx-presets">
            {STARTERS.map((st) => (
              <button
                key={st.title}
                type="button"
                aria-pressed={title === st.title}
                onClick={() => {
                  setTitle(st.title);
                  setSeasonal(false);
                  setRule(st.rule);
                }}
              >
                {st.title}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="fx-card">
        <h2 className="fx-card-title">The job</h2>
        <label className="fx-field">
          <span className="fx-label">What needs doing</span>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Pump the septic tank" maxLength={140} />
        </label>
        <label className="fx-field">
          <span className="fx-label">
            Instructions <span className="opt">optional: steps, parts, who to call</span>
          </span>
          <textarea rows={3} value={details} onChange={(e) => setDetails(e.target.value)} />
        </label>
        <div className="fx-row2">
          <label className="fx-field">
            <span className="fx-label">Where</span>
            <select value={areaId} onChange={(e) => setAreaId(e.target.value)}>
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
          <label className="fx-field">
            <span className="fx-label">Equipment</span>
            <select
              value={itemId}
              onChange={(e) => {
                setItemId(e.target.value);
                const it = items.find((i) => i.id === e.target.value);
                if (it?.areaId) setAreaId(it.areaId);
              }}
            >
              <option value="">None</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                  {i.tag ? ` (${i.tag})` : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="fx-field" style={{ marginTop: 16 }}>
          <span className="fx-label">Who does it</span>
          <div className="fx-pick" role="group" aria-label="Who does it">
            <button type="button" aria-pressed={!assignee} onClick={() => setAssignee("")}>
              Whoever&apos;s free
            </button>
            {techs.map((t) => (
              <button key={t.email} type="button" aria-pressed={assignee === t.email} onClick={() => setAssignee(t.email)}>
                {t.name.split(" ")[0]}
              </button>
            ))}
          </div>
          {assignee && !techs.some((t) => t.email === assignee) && <p className="fx-hint">This job was for someone no longer on the team. Pick who does it now.</p>}
        </div>
        <div className="fx-row2">
          <label className="fx-field">
            <span className="fx-label">Priority</span>
            <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABEL[p]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="fx-card">
        <h2 className="fx-card-title">How often</h2>
        <div className="fx-presets">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setSeasonal(false);
                setRule({ ...p.rule, basis: rule.basis });
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="fx-field">
          <span className="fx-label">Repeat every</span>
          <div className="fx-inline">
            <input type="number" min={1} max={365} value={rule.every} onChange={(e) => patch({ every: Math.max(1, Number(e.target.value) || 1) })} aria-label="Every how many" />
            <select value={rule.freq} onChange={(e) => patch({ freq: e.target.value as Freq })} aria-label="Unit">
              {(Object.keys(FREQ_WORD) as Freq[]).map((f) => (
                <option key={f} value={f}>
                  {FREQ_WORD[f][rule.every === 1 ? 0 : 1]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {rule.freq === "week" && (
          <div className="fx-field">
            <span className="fx-label">On</span>
            <div className="fx-days" role="group" aria-label="Days of the week">
              {[1, 2, 3, 4, 5, 6, 0].map((w) => {
                const current = rule.weekdays?.length ? rule.weekdays : [startWeekday];
                return (
                  <button key={w} type="button" aria-pressed={current.includes(w)} aria-label={WEEKDAY_LONG[w]} onClick={() => patch({ weekdays: toggleIn(current, w) })}>
                    {WEEKDAY_SHORT[w]}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {(rule.freq === "month" || rule.freq === "year") && (
          <div className="fx-field">
            <span className="fx-label">On</span>
            <div className="fx-seg" style={{ "--n": 2, marginBottom: 10 } as React.CSSProperties}>
              <button type="button" aria-pressed={rule.monthMode !== "nth"} onClick={() => patch({ monthMode: "day" })}>
                A date
                <small>e.g. the 1st</small>
              </button>
              <button type="button" aria-pressed={rule.monthMode === "nth"} onClick={() => patch({ monthMode: "nth" })}>
                A weekday
                <small>e.g. 2nd Tuesday</small>
              </button>
            </div>
            <div className="fx-inline">
              {rule.freq === "year" && (
                <select value={rule.month ?? Number(startOn.slice(5, 7))} onChange={(e) => patch({ month: Number(e.target.value) })} aria-label="Month">
                  {MONTH_SHORT.map((m, i) => (
                    <option key={m} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
              {rule.monthMode === "nth" ? (
                <>
                  <span>the</span>
                  <select value={rule.nth ?? Math.min(4, Math.ceil(startDay / 7))} onChange={(e) => patch({ nth: Number(e.target.value) })} aria-label="Which one">
                    {ORDINALS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <select value={rule.nthWeekday ?? startWeekday} onChange={(e) => patch({ nthWeekday: Number(e.target.value) })} aria-label="Weekday">
                    {[1, 2, 3, 4, 5, 6, 0].map((w) => (
                      <option key={w} value={w}>
                        {WEEKDAY_LONG[w]}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <select value={rule.monthDay ?? startDay} onChange={(e) => patch({ monthDay: Number(e.target.value) })} aria-label="Day of the month">
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      {rule.freq === "year" ? d : `the ${nth(d)}`}
                    </option>
                  ))}
                  <option value={-1}>the last day</option>
                </select>
              )}
            </div>
            {rule.monthMode !== "nth" && (rule.monthDay ?? startDay) > 28 && <p className="fx-hint">In shorter months it falls on the last day.</p>}
          </div>
        )}

        <label className="fx-toggle">
          <span>
            Only part of the year
            <small>Seasonal work, like spring and summer only</small>
          </span>
          <input type="checkbox" checked={seasonal} onChange={(e) => setSeasonal(e.target.checked)} />
        </label>
        {seasonal && (
          <div className="fx-field" style={{ marginTop: 6 }}>
            <div className="fx-days months" role="group" aria-label="Months">
              {MONTH_SHORT.map((m, i) => (
                <button key={m} type="button" aria-pressed={!!rule.months?.includes(i + 1)} onClick={() => patch({ months: toggleIn(rule.months, i + 1) })}>
                  {m}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="fx-field" style={{ marginTop: 12 }}>
          <span className="fx-label">Count the next one from</span>
          <div className="fx-seg" style={{ "--n": 2 } as React.CSSProperties}>
            <button type="button" aria-pressed={rule.basis === "calendar"} onClick={() => patch({ basis: "calendar" })}>
              The calendar
              <small>Stays on its dates</small>
            </button>
            <button type="button" aria-pressed={rule.basis === "completion"} onClick={() => patch({ basis: "completion" })}>
              When it&apos;s done
              <small>A late job pushes the next back</small>
            </button>
          </div>
        </div>
      </div>

      <div className="fx-card">
        <h2 className="fx-card-title">When</h2>
        <div className="fx-row2">
          <label className="fx-field">
            <span className="fx-label">{schedule ? "Next due" : "First due"}</span>
            <input type="date" value={startOn} onChange={(e) => e.target.value && setStartOn(e.target.value)} />
          </label>
          <label className="fx-field">
            <span className="fx-label">Create the job early</span>
            <div className="fx-inline">
              <input type="number" min={0} max={60} value={leadDays} onChange={(e) => setLeadDays(Math.max(0, Math.min(60, Number(e.target.value) || 0)))} aria-label="Days early" />
              <span>days before</span>
            </div>
            <span className="fx-hint">Time to order parts or book a vendor.</span>
          </label>
        </div>
        <div className="fx-summary-line">{describeRule(effective, anchor)}</div>
        <div className="fx-next-dates">
          {preview.length
            ? effective.basis === "completion"
              ? `First due ${shortDay(preview[0])}. After that, counted from when each one is done.`
              : `Next: ${preview.map(shortDay).join(" · ")}`
            : "That combination never happens. Check the days and months."}
        </div>
      </div>

      {error && (
        <div className="fx-notice err" role="alert" style={{ marginTop: 12 }}>
          {error}
        </div>
      )}
      {note && (
        <div className="fx-notice ok" style={{ marginTop: 12 }}>
          {note}
        </div>
      )}

      {schedule && (
        <div className="fx-btns" style={{ marginTop: 12 }}>
          <button className="fx-btn ghost small" disabled={busy || !schedule.nextDueOn || !schedule.active} onClick={() => act(() => runScheduleNow(schedule.id), "Made the next job.")}>
            Make the next one now
          </button>
          <button
            className="fx-btn ghost small"
            disabled={busy || !schedule.nextDueOn}
            onClick={() =>
              schedule.nextDueOn &&
              confirm(`Skip ${shortDay(schedule.nextDueOn)}? No job is made for that date.`) &&
              act(() => skipNextDate(schedule.id), `Skipped ${shortDay(schedule.nextDueOn)}.`)
            }
          >
            Skip the next one
          </button>
          <button className="fx-btn ghost small" disabled={busy} onClick={() => act(() => setScheduleActive(schedule.id, !schedule.active), schedule.active ? "Paused." : "Resumed.")}>
            {schedule.active ? "Pause" : "Resume"}
          </button>
          <button
            className="fx-btn danger small"
            disabled={busy}
            onClick={() => confirm(`Delete “${schedule.title}”? Jobs it already created stay.`) && act(() => deleteSchedule(schedule.id), "Deleted.", true)}
          >
            Delete
          </button>
        </div>
      )}

      <div className="fx-actionbar">
        <button className="fx-btn block" onClick={save} disabled={busy || !title.trim()}>
          {busy ? "Saving…" : schedule ? "Save changes" : "Add recurring job"}
        </button>
      </div>
    </>
  );
}
