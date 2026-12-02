"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildBracket,
  currentRound,
  standing,
  teamLong,
  teamShort,
  type Bracket,
  type Match,
} from "@/lib/shootout/bracket";
import { resultText, shortDate, windowLabel } from "@/lib/shootout/format";
import type { Result, RoundSpec, Shootout, Team } from "@/lib/shootout/types";
import MatchCard from "./MatchCard";

// The bracket you can explore: find your team, switch between the flights and
// the Championship, and follow a team's path. Wide screens get the full tree
// with its joining lines; phones get one round at a time (a 16-team tree can't
// be read at phone width). The staff screens use the same component with
// onPick, which turns each playable match into a button.
//
// The bracket is worked out here from the draw and the results — the same pure
// function the server uses (lib/shootout/bracket.ts).

export interface BracketExplorerProps {
  shootout: Pick<Shootout, "flightNames" | "flightSize" | "rounds">;
  teams: Team[];
  results: Result[];
  today: string;
  /** Remembers the visitor's team between visits (per Shootout). */
  storageKey?: string;
  showFinder?: boolean;
  onPick?: (m: Match) => void;
}

const CHAMP = -1;

function Trophy({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
      <path d="M17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

/** One stage (a flight, or the Championship) as a tree, ending in its winner. */
function Tree({
  rounds,
  specs,
  winnerLabel,
  winner,
  current,
  today,
  hl,
  onHover,
  onPick,
}: {
  rounds: Match[][];
  specs: RoundSpec[];
  winnerLabel: string;
  winner: Team | null;
  current: number | null;
  today: string;
  hl: string | null;
  onHover: (id: string | null) => void;
  onPick?: (m: Match) => void;
}) {
  const wins = (m: Match | undefined) => !!hl && m?.winner?.id === hl;
  const inIt = (m: Match) => !!hl && (m.top.team?.id === hl || m.bottom.team?.id === hl);
  const cell = (m: Match, r: number) => (
    <div key={m.key} className={`sho-cell has-out${r > 0 ? " has-in" : ""}${wins(m) ? " lit" : ""}${r > 0 && inIt(m) ? " lit-in" : ""}`}>
      <MatchCard match={m} round={specs[m.round - 1]} today={today} hl={hl} onHover={onHover} onPick={onPick} />
    </div>
  );
  return (
    <div className="sho-tree-scroll" onMouseLeave={() => onHover(null)}>
      {/* A short tree (the Championship) shouldn't stretch across the page. */}
      <div
        className="sho-tree"
        style={{
          maxWidth: (rounds.length + 1) * 330,
          // Scrolls sideways only when the columns can't fit at their narrowest.
          minWidth: rounds.length * 188 + 150 + rounds.length * 30,
          gridTemplateColumns: `repeat(${rounds.length}, minmax(188px, 1fr)) minmax(150px, 0.85fr)`,
        }}
      >
        {rounds.map((round, r) => {
          const spec = specs[round[0].round - 1];
          const done = round.every((m) => m.status !== "ready" && m.status !== "waiting");
          const isCur = current === round[0].round - 1;
          const pairs: Match[][] = [];
          if (round.length > 1) for (let i = 0; i < round.length; i += 2) pairs.push([round[i], round[i + 1]]);
          return (
            <div className="sho-col" key={r}>
              <div className={`sho-col-head${isCur ? " is-current" : done ? " is-done" : ""}`}>
                <div className="r">{spec?.name ?? `Round ${round[0].round}`}</div>
                <div className="d">{spec ? windowLabel(spec.startsOn, spec.endsOn) : ""}</div>
              </div>
              <div className="sho-col-body">
                {round.length === 1
                  ? cell(round[0], r)
                  : pairs.map(([a, b]) => (
                      <div key={a.key} className={`sho-pair${wins(a) ? " lit-top" : wins(b) ? " lit-bottom" : ""}`}>
                        {cell(a, r)}
                        {cell(b, r)}
                      </div>
                    ))}
              </div>
            </div>
          );
        })}
        <div className="sho-col">
          <div className="sho-col-head ghost">
            <div className="r">{winnerLabel}</div>
            <div className="d">&nbsp;</div>
          </div>
          <div className="sho-col-body">
            <div className={`sho-cell has-in${winner && hl === winner.id ? " lit-in" : ""}`}>
              <div className={`sho-winner${winner ? "" : " is-pending"}`}>
                <Trophy />
                <div className="lbl">{winnerLabel}</div>
                <div className="who">{winner ? teamShort(winner) : "To be decided"}</div>
                {winner && <div className="full">{teamLong(winner)}</div>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Phones: one round at a time. */
function RoundList({
  rounds,
  specs,
  current,
  today,
  hl,
  onPick,
  pick,
  setPick,
}: {
  rounds: Match[][];
  specs: RoundSpec[];
  current: number | null;
  today: string;
  hl: string | null;
  onPick?: (m: Match) => void;
  pick: number;
  setPick: (i: number) => void;
}) {
  const i = Math.min(pick, rounds.length - 1);
  const round = rounds[i];
  const spec = specs[round[0].round - 1];
  const decided = round.filter((m) => m.status === "decided").length;
  const real = round.filter((m) => m.status !== "bye" && m.status !== "empty").length;
  return (
    <div className="sho-list">
      <div className="sho-rounds" role="group" aria-label="Round">
        {rounds.map((r, k) => (
          <button key={k} type="button" className="sho-chip" aria-pressed={k === i} onClick={() => setPick(k)}>
            {specs[r[0].round - 1]?.name ?? `Round ${r[0].round}`}
            {current === r[0].round - 1 ? " •" : ""}
          </button>
        ))}
      </div>
      <div className="sho-list-head">
        <b>{spec?.name ?? `Round ${round[0].round}`}</b>
        <span>
          {spec ? windowLabel(spec.startsOn, spec.endsOn) : ""}
          {real ? ` · ${decided}/${real} played` : ""}
        </span>
      </div>
      <div className="sho-list-grid">
        {round.map((m) => (
          <MatchCard key={m.key} match={m} round={spec} today={today} hl={hl} onPick={onPick} />
        ))}
      </div>
    </div>
  );
}

function defaultTab(b: Bracket, cur: number | null): number {
  if (b.championship.length && cur !== null && cur >= b.flightRounds) return CHAMP;
  return 0;
}

/** On phones, the round to open on: the one in play inside this stage, else the earliest unfinished. */
function defaultRound(rounds: Match[][], cur: number | null): number {
  const k = rounds.findIndex((r) => r[0].round - 1 === cur);
  if (k >= 0) return k;
  const open = rounds.findIndex((r) => r.some((m) => m.status === "ready"));
  return open >= 0 ? open : rounds.length - 1;
}

export default function BracketExplorer({ shootout, teams, results, today, storageKey, showFinder = true, onPick }: BracketExplorerProps) {
  const b = useMemo(() => buildBracket(teams, results, shootout), [teams, results, shootout]);
  const cur = useMemo(() => currentRound(shootout.rounds, today)?.index ?? null, [shootout.rounds, today]);
  const [tab, setTab] = useState(() => defaultTab(b, cur));
  const stageRounds = tab === CHAMP ? b.championship : (b.flights[tab]?.rounds ?? []);
  const [roundPick, setRoundPick] = useState<Record<number, number>>({});
  const [pinned, setPinned] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const hl = hover ?? pinned;

  // A returning visitor's own team, remembered on this device only.
  useEffect(() => {
    if (!storageKey) return;
    try {
      const id = localStorage.getItem(storageKey);
      if (id && teams.some((t) => t.id === id)) choose(id, false);
    } catch {
      // storage unavailable — fine
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return teams
      .filter((t) => t.players.some((p) => `${p.first} ${p.last}`.toLowerCase().includes(s) || p.last.toLowerCase().startsWith(s)))
      .slice(0, 8);
  }, [q, teams]);

  function choose(id: string, remember = true) {
    const t = teams.find((x) => x.id === id);
    if (!t) return;
    setPinned(id);
    setQ("");
    setOpen(false);
    const st = standing(b, id);
    const m = st.kind === "none" ? null : st.match;
    const nextTab = m && m.stage.kind === "championship" ? CHAMP : t.flight - 1;
    setTab(nextTab);
    if (m) {
      const rounds = nextTab === CHAMP ? b.championship : b.flights[nextTab].rounds;
      const k = rounds.findIndex((r) => r.some((x) => x.key === m.key));
      if (k >= 0) setRoundPick((p) => ({ ...p, [nextTab]: k }));
    }
    if (remember && storageKey) {
      try {
        localStorage.setItem(storageKey, id);
      } catch {
        // ignore
      }
    }
  }

  function forget() {
    setPinned(null);
    if (storageKey) {
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
    }
  }

  const pinnedTeam = pinned ? teams.find((t) => t.id === pinned) : undefined;
  const st = pinned ? standing(b, pinned) : null;
  const specs = shootout.rounds;
  const rname = (m: Match) => specs[m.round - 1]?.name ?? `Round ${m.round}`;

  return (
    <div>
      {showFinder && (
        <div className="sho-finder">
          <div className="sho-finder-row">
            <label htmlFor="sho-q">Find your team</label>
            <div className="sho-search" ref={boxRef}>
              <SearchIcon />
              <input
                id="sho-q"
                type="search"
                autoComplete="off"
                placeholder="Type a last name — e.g. Doyle"
                value={q}
                role="combobox"
                aria-expanded={open && matches.length > 0}
                aria-controls="sho-q-list"
                onChange={(e) => {
                  setQ(e.target.value);
                  setOpen(true);
                  setSel(0);
                }}
                onFocus={() => setOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSel((s) => Math.min(s + 1, matches.length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSel((s) => Math.max(s - 1, 0));
                  } else if (e.key === "Enter" && matches[sel]) {
                    e.preventDefault();
                    choose(matches[sel].id);
                  } else if (e.key === "Escape") setOpen(false);
                }}
              />
              {open && matches.length > 0 && (
                <ul className="sho-suggest" id="sho-q-list" role="listbox">
                  {matches.map((t, i) => (
                    <li key={t.id}>
                      <button type="button" role="option" aria-selected={i === sel} onClick={() => choose(t.id)}>
                        <span className="t">{teamShort(t)}</span>
                        <span>{teamLong(t)}</span>
                        <span className="f">
                          {shootout.flightNames[t.flight - 1]} · #{t.seed}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {open && q.trim().length >= 2 && matches.length === 0 && (
                <ul className="sho-suggest">
                  <li style={{ padding: "10px", color: "var(--muted)" }}>No team with that name.</li>
                </ul>
              )}
            </div>
          </div>

          {pinnedTeam && st && st.kind !== "none" && (
            <div className={`sho-standing${st.kind === "out" ? " out" : st.kind === "champion" ? " champ" : ""}`}>
              <div>
                <div className="who">{teamShort(pinnedTeam)}</div>
                <div className="meta">
                  {teamLong(pinnedTeam)} · {shootout.flightNames[pinnedTeam.flight - 1]}, #{pinnedTeam.seed}
                </div>
              </div>
              <div className="next">
                {st.kind === "champion" && (
                  <>
                    <b>Champions</b>
                    {st.match.result ? `Won the ${rname(st.match)} ${resultText(st.match.result)}` : ""}
                  </>
                )}
                {st.kind === "out" && (
                  <>
                    <b>Out in the {rname(st.match)}</b>
                    Lost to {teamShort(st.by)} {st.match.result ? resultText(st.match.result) : ""}
                  </>
                )}
                {st.kind === "playing" && (
                  <>
                    <b>
                      {rname(st.match)} vs {teamShort(st.against)}
                    </b>
                    {specs[st.match.round - 1]?.endsOn ? `Complete by ${shortDate(specs[st.match.round - 1].endsOn)}` : "Date to come"}
                  </>
                )}
                {st.kind === "waiting" && (
                  <>
                    <b>Next: {rname(st.match)}</b>
                    vs {st.from ? st.from.replace(/^Winner /, "the winner of ") : "to be decided"}
                    {specs[st.match.round - 1]?.endsOn ? ` · by ${shortDate(specs[st.match.round - 1].endsOn)}` : ""}
                  </>
                )}
              </div>
              <button type="button" className="sho-x" onClick={forget}>
                Clear
              </button>
            </div>
          )}
        </div>
      )}

      <div className="sho-tabs" role="tablist" aria-label="Bracket" style={{ marginTop: showFinder ? 24 : 0 }}>
        {b.flights.map((f, i) => {
          const live = f.rounds.some((r) => r.some((m) => m.status === "ready"));
          return (
            <button key={i} type="button" role="tab" className="sho-tab" aria-selected={tab === i} onClick={() => setTab(i)}>
              {f.name}
              {live && cur !== null && cur < b.flightRounds && <span className="dot" aria-hidden />}
            </button>
          );
        })}
        {b.championship.length > 0 && (
          <button type="button" role="tab" className="sho-tab" aria-selected={tab === CHAMP} onClick={() => setTab(CHAMP)}>
            Championship
            {cur !== null && cur >= b.flightRounds && <span className="dot" aria-hidden />}
          </button>
        )}
      </div>

      {stageRounds.length > 0 && (
        <>
          <Tree
            rounds={stageRounds}
            specs={specs}
            winnerLabel={tab === CHAMP || b.championship.length === 0 ? "Champions" : `${b.flights[tab].name} winner`}
            winner={tab === CHAMP ? b.champion : b.flights[tab].winner}
            current={cur}
            today={today}
            hl={hl}
            onHover={setHover}
            onPick={onPick}
          />
          <RoundList
            rounds={stageRounds}
            specs={specs}
            current={cur}
            today={today}
            hl={pinned}
            onPick={onPick}
            pick={roundPick[tab] ?? defaultRound(stageRounds, cur)}
            setPick={(k) => setRoundPick((p) => ({ ...p, [tab]: k }))}
          />
        </>
      )}
    </div>
  );
}
