"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { seedOrder } from "@/lib/shootout/bracket";
import { EMAIL_RE, parseTeamList } from "@/lib/shootout/format";
import { saveFlight, type TeamInput } from "@/lib/shootout/actions";
import type { Player, Shootout, Team } from "@/lib/shootout/types";

// One flight at a time: a row per place in the draw (1 to the draw size), the
// two partners and their email addresses. A team keeps its results when only
// its details change; moving it to another place re-draws the bracket.
//
// "Paste the draw" reads the bracket sheet's own lines — "Doyle, Tyler +
// Medved, Shawn 1" — so a draw made in Golf Genius or a spreadsheet goes in at
// once.

interface Row {
  id: string | null;
  seed: number;
  players: [Player, Player];
}

const blank = (): [Player, Player] => [
  { first: "", last: "", email: "" },
  { first: "", last: "", email: "" },
];

function rowsFor(teams: Team[], flight: number, size: number): Row[] {
  const by = new Map(teams.filter((t) => t.flight === flight).map((t) => [t.seed, t]));
  const rows: Row[] = [];
  for (let seed = 1; seed <= size; seed++) {
    const t = by.get(seed);
    rows.push(
      t
        ? { id: t.id, seed, players: t.players.map((p) => ({ first: p.first, last: p.last, email: p.email ?? "" })) as [Player, Player] }
        : { id: null, seed, players: blank() },
    );
  }
  // Any team sitting beyond the draw size (format changed) stays visible.
  for (const t of teams.filter((x) => x.flight === flight && x.seed > size))
    rows.push({ id: t.id, seed: t.seed, players: t.players.map((p) => ({ ...p, email: p.email ?? "" })) as [Player, Player] });
  return rows;
}

const filled = (r: Row) => r.players.some((p) => p.first.trim() || p.last.trim());
const key = (r: Pick<Row, "players">) => r.players.map((p) => p.last.trim().toLowerCase()).join("+");

export default function TeamsEditor({ shootout: s, teams }: { shootout: Shootout; teams: Team[] }) {
  const router = useRouter();
  const initial = useMemo(() => s.flightNames.map((_, i) => rowsFor(teams, i + 1, s.flightSize)), [teams, s]);
  const [flights, setFlights] = useState<Row[][]>(initial);
  const [dirty, setDirty] = useState<boolean[]>(s.flightNames.map(() => false));
  const [tab, setTab] = useState(0);
  const [paste, setPaste] = useState("");
  const [pasteErr, setPasteErr] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();

  const opp = useMemo(() => {
    const order = seedOrder(s.flightSize);
    const m = new Map<number, number>();
    for (let i = 0; i < order.length; i += 2) {
      m.set(order[i], order[i + 1]);
      m.set(order[i + 1], order[i]);
    }
    return m;
  }, [s.flightSize]);

  const rows = flights[tab];
  const all = flights.flat().filter(filled);
  const players = all.length * 2;
  const withEmail = all.reduce((n, r) => n + r.players.filter((p) => p.email && EMAIL_RE.test(p.email)).length, 0);

  function update(fn: (rows: Row[]) => Row[]) {
    setFlights((f) => f.map((r, i) => (i === tab ? fn(r) : r)));
    setDirty((d) => d.map((x, i) => (i === tab ? true : x)));
    setMsg(null);
  }

  function setPlayer(idx: number, p: 0 | 1, field: keyof Player, value: string) {
    update((rs) => rs.map((r, i) => (i === idx ? { ...r, players: r.players.map((pl, k) => (k === p ? { ...pl, [field]: value } : pl)) as [Player, Player] } : r)));
  }

  function fromPaste() {
    const { teams: parsed, errors } = parseTeamList(paste);
    setPasteErr(errors);
    if (errors.length || !parsed.length) return;
    const over = parsed.filter((t) => t.seed > s.flightSize);
    if (over.length) return setPasteErr([`Places run from 1 to ${s.flightSize}; the list has a ${over[0].seed}.`]);
    // Keep the ids of teams already in this flight, so their results stay.
    const known = new Map(rows.filter((r) => r.id && filled(r)).map((r) => [key(r), r.id]));
    const by = new Map(parsed.map((t) => [t.seed, t]));
    update(() => {
      const next: Row[] = [];
      for (let seed = 1; seed <= s.flightSize; seed++) {
        const t = by.get(seed);
        next.push(
          t
            ? { id: known.get(key(t)) ?? null, seed, players: t.players.map((p) => ({ first: p.first, last: p.last, email: p.email ?? "" })) as [Player, Player] }
            : { id: null, seed, players: blank() },
        );
      }
      return next;
    });
    setPaste("");
  }

  function save() {
    setMsg(null);
    start(async () => {
      let cleared = 0;
      for (let i = 0; i < flights.length; i++) {
        if (!dirty[i]) continue;
        const input: TeamInput[] = flights[i].filter(filled).map((r) => ({ id: r.id, seed: Number(r.seed), players: r.players }));
        const res = await saveFlight(s.id, i + 1, input);
        if (!res.ok) {
          setTab(i);
          return setMsg({ ok: false, text: `${s.flightNames[i]}: ${res.error}` });
        }
        cleared += res.value.cleared;
        setDirty((d) => d.map((x, k) => (k === i ? false : x)));
      }
      setMsg({ ok: true, text: `Saved.${cleared ? ` ${cleared} result${cleared === 1 ? "" : "s"} no longer fit the draw and were cleared.` : ""}` });
      router.refresh();
    });
  }

  const anyDirty = dirty.some(Boolean);

  return (
    <>
      <div className="sho-panel">
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
          <div className="sho-segs" role="tablist">
            {s.flightNames.map((n, i) => (
              <button key={i} type="button" aria-pressed={tab === i} onClick={() => setTab(i)}>
                {n} · {flights[i].filter(filled).length}
                {dirty[i] ? " •" : ""}
              </button>
            ))}
          </div>
          <span className="lead" style={{ margin: 0 }}>
            {all.length} teams · {players} players · {withEmail} of {players} with an email address
          </span>
        </div>

        <table className="sho-teams">
          <thead>
            <tr>
              <th>Place</th>
              <th>Player 1 — first</th>
              <th>Last</th>
              <th>Email</th>
              <th />
              <th>Player 2 — first</th>
              <th>Last</th>
              <th>Email</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${tab}-${i}`} className={filled(r) ? "" : "empty"}>
                <td className="seed">
                  <input
                    type="number"
                    min={1}
                    max={s.flightSize}
                    value={r.seed}
                    title={opp.get(r.seed) ? `Plays #${opp.get(r.seed)} in the first round` : undefined}
                    aria-label="Place in the draw"
                    onChange={(e) => update((rs) => rs.map((x, k) => (k === i ? { ...x, seed: Number(e.target.value) } : x)))}
                  />
                </td>
                {([0, 1] as const).map((p) => (
                  <PlayerCells key={p} p={r.players[p]} n={p + 1} onChange={(f, v) => setPlayer(i, p, f, v)} plus={p === 0} />
                ))}
                <td className="act">
                  {filled(r) && (
                    <button
                      type="button"
                      className="rm"
                      title="Remove this team"
                      aria-label="Remove this team"
                      onClick={() => update((rs) => rs.map((x, k) => (k === i ? { id: null, seed: x.seed, players: blank() } : x)))}
                    >
                      ×
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details className="sho-panel">
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>Paste the {s.flightNames[tab]} draw</summary>
        <p className="lead" style={{ marginTop: 10 }}>
          One team per line, as on the bracket sheet: <code>Doyle, Tyler + Medved, Shawn 1</code>. The number is the team&apos;s place; leave it off and
          teams fill places in order. An email after a name — <code>Medved, Shawn shawn@example.com</code> — is picked up too. This replaces the{" "}
          {s.flightNames[tab]} list below (nothing is saved until you press Save).
        </p>
        <textarea rows={8} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"Doyle, Tyler + Medved, Shawn 1\nBorn, Rob + Smith, Scott 16"} />
        {pasteErr.length > 0 && (
          <ul className="sho-err" style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            {pasteErr.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <button type="button" className="btn secondary" style={{ marginTop: 10 }} onClick={fromPaste} disabled={!paste.trim()}>
          Fill {s.flightNames[tab]} from this list
        </button>
      </details>

      <div className="sho-savebar">
        <span className={`note${msg ? (msg.ok ? " ok" : " err") : ""}`}>
          {msg ? msg.text : anyDirty ? "Unsaved changes." : "Every change here re-draws the bracket when saved."}
        </span>
        <button type="button" className="btn" onClick={save} disabled={busy || !anyDirty}>
          {busy ? "Saving…" : "Save teams"}
        </button>
      </div>
    </>
  );
}

function PlayerCells({ p, n, onChange, plus }: { p: Player; n: number; onChange: (f: keyof Player, v: string) => void; plus: boolean }) {
  const bad = !!p.email && !EMAIL_RE.test(p.email);
  return (
    <>
      <td>
        <input type="text" value={p.first} placeholder="First" aria-label={`Player ${n} first name`} onChange={(e) => onChange("first", e.target.value)} />
      </td>
      <td>
        <input type="text" value={p.last} placeholder="Last" aria-label={`Player ${n} last name`} onChange={(e) => onChange("last", e.target.value)} />
      </td>
      <td>
        <input
          type="email"
          value={p.email ?? ""}
          placeholder="Email"
          aria-label={`Player ${n} email`}
          aria-invalid={bad}
          style={bad ? { borderColor: "var(--red)" } : undefined}
          onChange={(e) => onChange("email", e.target.value)}
        />
      </td>
      {plus && <td className="plus">+</td>}
    </>
  );
}
