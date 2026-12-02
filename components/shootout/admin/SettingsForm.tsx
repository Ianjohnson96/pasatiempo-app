"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { defaultRoundNames, fitRounds } from "@/lib/shootout/bracket";
import { slugify } from "@/lib/shootout/format";
import { deleteShootout, saveSettings, type SettingsInput } from "@/lib/shootout/actions";
import { FLIGHT_COUNTS, FLIGHT_SIZES, type Shootout } from "@/lib/shootout/types";

// One Shootout's settings, in the order they're usually set: the event, the
// format, the round dates, the rules, then publishing.

export default function SettingsForm({ shootout: s, teamCount }: { shootout: Shootout; teamCount: number }) {
  const router = useRouter();
  const [f, setF] = useState<SettingsInput>({
    name: s.name,
    season: s.season,
    seasonLabel: s.seasonLabel,
    slug: s.slug,
    format: s.format,
    flightNames: s.flightNames,
    flightSize: s.flightSize,
    rounds: fitRounds(s.rounds, s.flightNames.length, s.flightSize),
    rules: s.rules,
    contact: s.contact,
    published: s.published,
    featured: s.featured,
  });
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState("");
  const [busy, start] = useTransition();

  function set<K extends keyof SettingsInput>(k: K, v: SettingsInput[K]) {
    setF((x) => ({ ...x, [k]: v }));
    setDirty(true);
    setMsg(null);
  }

  function setFormat(count: number, size: number) {
    const names = Array.from({ length: count }, (_, i) => f.flightNames[i] ?? `Flight ${i + 1}`);
    // Round names follow the format; dates already entered stay with their round number.
    const defaults = defaultRoundNames(count, size);
    const rounds = defaults.map((name, i) => ({ name, startsOn: f.rounds[i]?.startsOn ?? null, endsOn: f.rounds[i]?.endsOn ?? null }));
    setF((x) => ({ ...x, flightNames: names, flightSize: size, rounds }));
    setDirty(true);
    setMsg(null);
  }

  function setRound(i: number, k: "name" | "startsOn" | "endsOn", v: string) {
    set(
      "rounds",
      f.rounds.map((r, j) => (j === i ? { ...r, [k]: k === "name" ? v : v || null } : r)),
    );
  }

  // Each window starts the day after the one before ends — offered, not forced.
  function chain() {
    const add = (d: string, n: number) => {
      const t = new Date(`${d}T12:00:00Z`);
      t.setUTCDate(t.getUTCDate() + n);
      return t.toISOString().slice(0, 10);
    };
    set(
      "rounds",
      f.rounds.map((r, i) => (i > 0 && !r.startsOn && f.rounds[i - 1].endsOn ? { ...r, startsOn: add(f.rounds[i - 1].endsOn!, 1) } : r)),
    );
  }

  function save() {
    start(async () => {
      const res = await saveSettings(s.id, f);
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      setDirty(false);
      setMsg({ ok: true, text: `Saved.${res.value.cleared ? ` ${res.value.cleared} result(s) no longer fit the new format and were cleared.` : ""}` });
      router.refresh();
    });
  }

  const publicUrl = f.featured ? "/shootout" : `/shootout/${slugify(f.slug) || "…"}`;

  return (
    <>
      <section className="sho-panel">
        <h2>The event</h2>
        <p className="lead">How the Shootout is named on the public page.</p>
        <div className="sho-grid2">
          <div className="field">
            <label htmlFor="st-name">Name</label>
            <input id="st-name" type="text" value={f.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="sho-grid2">
            <div className="field">
              <label>Season</label>
              <div className="sho-segs">
                {(["summer", "winter"] as const).map((x) => (
                  <button key={x} type="button" aria-pressed={f.season === x} onClick={() => set("season", x)}>
                    {x === "summer" ? "Summer" : "Winter"}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="st-year">Year</label>
              <input id="st-year" type="text" value={f.seasonLabel} onChange={(e) => set("seasonLabel", e.target.value)} />
            </div>
          </div>
        </div>
        <div className="sho-grid2">
          <div className="field">
            <label htmlFor="st-format">Format line</label>
            <input id="st-format" type="text" value={f.format} onChange={(e) => set("format", e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="st-slug">Page address</label>
            <input id="st-slug" type="text" value={f.slug} onChange={(e) => set("slug", e.target.value)} />
            <p className="hint" style={{ marginTop: 6 }}>
              /shootout/{slugify(f.slug) || "…"} — keep it once the link has gone out.
            </p>
          </div>
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="st-contact">Contact line (page footer)</label>
          <input id="st-contact" type="text" value={f.contact} onChange={(e) => set("contact", e.target.value)} placeholder="Questions, or to schedule your match: the Pro Shop, 831-…" />
        </div>
      </section>

      <section className="sho-panel">
        <h2>Format</h2>
        <p className="lead">
          Flights and the size of each draw. Fewer teams than places leaves byes — the top places get them. {teamCount ? `${teamCount} teams are entered.` : ""}
        </p>
        <div className="sho-grid2">
          <div className="field">
            <label>Flights</label>
            <div className="sho-segs">
              {FLIGHT_COUNTS.map((n) => (
                <button key={n} type="button" aria-pressed={f.flightNames.length === n} onClick={() => setFormat(n, f.flightSize)}>
                  {n === 1 ? "One flight" : `${n} flights`}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label>Places in each flight</label>
            <div className="sho-segs">
              {FLIGHT_SIZES.map((n) => (
                <button key={n} type="button" aria-pressed={f.flightSize === n} onClick={() => setFormat(f.flightNames.length, n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="sho-grid2">
          {f.flightNames.map((n, i) => (
            <div className="field" key={i}>
              <label htmlFor={`st-fl-${i}`}>Flight {i + 1} name</label>
              <input
                id={`st-fl-${i}`}
                type="text"
                value={n}
                onChange={(e) =>
                  set(
                    "flightNames",
                    f.flightNames.map((x, j) => (j === i ? e.target.value : x)),
                  )
                }
              />
            </div>
          ))}
        </div>
        {f.flightNames.length > 1 && (
          <p className="hint" style={{ margin: 0, color: "var(--ink-soft)", fontSize: 13.5 }}>
            The flight winners meet in the Championship{f.flightNames.length === 4 ? " (semifinals, then the final)" : ""}.
          </p>
        )}
      </section>

      <section className="sho-panel">
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <h2>Rounds &amp; deadlines</h2>
          <button type="button" className="btn secondary small" style={{ marginLeft: "auto" }} onClick={chain}>
            Fill start dates from the deadlines
          </button>
        </div>
        <p className="lead">Each round&apos;s play window. The last day is the deadline shown on every match and on the public page.</p>
        <div className="sho-roundrow head">
          <span />
          <span>Round</span>
          <span>Window opens</span>
          <span>Complete by</span>
        </div>
        {f.rounds.map((r, i) => (
          <div className="sho-roundrow" key={i}>
            <span className="num">{i + 1}</span>
            <input type="text" value={r.name} aria-label={`Round ${i + 1} name`} onChange={(e) => setRound(i, "name", e.target.value)} />
            <input type="date" value={r.startsOn ?? ""} aria-label={`Round ${i + 1} opens`} onChange={(e) => setRound(i, "startsOn", e.target.value)} />
            <input type="date" value={r.endsOn ?? ""} aria-label={`Round ${i + 1} deadline`} onChange={(e) => setRound(i, "endsOn", e.target.value)} />
          </div>
        ))}
      </section>

      <section className="sho-panel">
        <h2>Rules &amp; information</h2>
        <p className="lead">
          Shown on the public page. Start a line with <code>## </code> for a heading and <code>- </code> for a bullet; leave a blank line between paragraphs.
        </p>
        <textarea rows={18} value={f.rules} onChange={(e) => set("rules", e.target.value)} />
      </section>

      <section className="sho-panel">
        <h2>Publishing</h2>
        <label className="sho-switch">
          <input type="checkbox" checked={f.published} onChange={(e) => set("published", e.target.checked)} />
          <span>
            <b>Published</b>
            <span>Members can see this Shootout at {publicUrl}. Unpublished, only staff see it.</span>
          </span>
        </label>
        <label className="sho-switch">
          <input type="checkbox" checked={f.featured} onChange={(e) => set("featured", e.target.checked)} />
          <span>
            <b>The current Shootout</b>
            <span>Shown at /shootout, the address to share. Marking this one current un-marks any other.</span>
          </span>
        </label>
        <p className="lead" style={{ margin: "8px 0 0" }}>
          The whole public site can also be switched off from the Club Hub (super admin).
        </p>
      </section>

      <section className="sho-panel" style={{ borderColor: "#f1c9c5" }}>
        <h2 style={{ color: "var(--red)" }}>Delete this Shootout</h2>
        <p className="lead">Removes the Shootout, its teams and every result. This can&apos;t be undone.</p>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <input type="text" style={{ maxWidth: 220 }} placeholder='Type "delete"' value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          <button
            type="button"
            className="btn danger"
            disabled={busy || confirm.trim().toLowerCase() !== "delete"}
            onClick={() =>
              start(async () => {
                const res = await deleteShootout(s.id, confirm);
                if (res.ok) router.push("/admin/shootout");
                else setMsg({ ok: false, text: res.error });
              })
            }
          >
            Delete Shootout
          </button>
        </div>
      </section>

      <div className="sho-savebar">
        <span className={`note${msg ? (msg.ok ? " ok" : " err") : ""}`}>{msg ? msg.text : dirty ? "Unsaved changes." : "All changes saved."}</span>
        <button type="button" className="btn" onClick={save} disabled={busy || !dirty}>
          {busy ? "Saving…" : "Save settings"}
        </button>
      </div>
    </>
  );
}
