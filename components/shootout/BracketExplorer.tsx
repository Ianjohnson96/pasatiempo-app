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
import { longDate, resultText, windowLabel } from "@/lib/shootout/format";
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
  /** Shown at the right-hand end of the view tabs (the print button). */
  tabsExtra?: React.ReactNode;
}

const CHAMP = -1;

/**
 * An all-day calendar event on the match deadline, so the date is in the
 * member's phone. A plain .ics file opens in Apple, Google and Outlook
 * calendars alike.
 */
function downloadDeadline(date: string, title: string, url: string) {
  const d = date.replace(/-/g, "");
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const end = next.toISOString().slice(0, 10).replace(/-/g, "");
  const esc = (t: string) => t.replace(/[\\,;]/g, (c) => `\\${c}`);
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pasatiempo Men's Club//Shootout//EN",
    "BEGIN:VEVENT",
    `UID:shootout-${d}-${Math.random().toString(36).slice(2)}@pasatiempo`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${esc(`${title} (last day to play)`)}`,
    `DESCRIPTION:${esc(`Let the Pro Shop know when your match is scheduled. ${url}`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = "shootout-deadline.ics";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** The "This round" view: every match of the round being played, all flights together. */
const NOW = -2;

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
            <div className="sho-col" key={r} style={{ "--c": r } as React.CSSProperties}>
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
        <div className="sho-col sho-col-end" style={{ "--c": rounds.length } as React.CSSProperties}>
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
  if (cur !== null && !b.champion && b.all.some((m) => m.round === cur + 1)) return NOW;
  if (b.championship.length && cur !== null && cur >= b.flightRounds) return CHAMP;
  return 0;
}

/** Every match of one round, flight by flight — what's being played right now. */
function RoundBoard({
  b,
  round,
  specs,
  flightNames,
  today,
  hl,
  onPick,
}: {
  b: Bracket;
  round: number;
  specs: RoundSpec[];
  flightNames: string[];
  today: string;
  hl: string | null;
  onPick?: (m: Match) => void;
}) {
  // This round's matches, plus any from earlier rounds still unplayed past
  // their deadline — the ones people are actually still playing.
  const ms = b.all.filter((m) => (m.round === round && m.status !== "empty") || (m.round < round && m.status === "ready"));
  const late = ms.some((m) => m.round < round);
  const groups = new Map<string, Match[]>();
  for (const m of ms) {
    const stage = m.stage.kind === "championship" ? "Championship" : flightNames[m.stage.flight - 1];
    const g = late && m.round < round ? `${stage}, ${(specs[m.round - 1]?.name ?? `round ${m.round}`).toLowerCase()} (past the deadline)` : stage;
    groups.set(g, [...(groups.get(g) ?? []), m]);
  }
  return (
    <div className="sho-board">
      {[...groups].map(([name, list]) => (
        <section key={name} className="sho-board-group">
          {(groups.size > 1 || late) && <h3>{name}</h3>}
          <div className="sho-board-grid">
            {list.map((m) => (
              <MatchCard key={m.key} match={m} round={specs[m.round - 1]} today={today} hl={hl} onPick={onPick} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** On phones, the round to open on: the one in play inside this stage, else the earliest unfinished. */
function defaultRound(rounds: Match[][], cur: number | null): number {
  const k = rounds.findIndex((r) => r[0].round - 1 === cur);
  if (k >= 0) return k;
  const open = rounds.findIndex((r) => r.some((m) => m.status === "ready"));
  return open >= 0 ? open : rounds.length - 1;
}

export default function BracketExplorer({ shootout, teams, results, today, storageKey, showFinder = true, onPick, tabsExtra }: BracketExplorerProps) {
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
  // The bracket draws itself in once, the first time it scrolls into view.
  const viewRef = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = viewRef.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen, tab]);
  const hl = hover ?? pinned;

  // A returning visitor's own team, remembered on this device only.
  // A shared link (?team=…) wins over the team remembered on this device.
  useEffect(() => {
    const linked = new URLSearchParams(window.location.search).get("team");
    if (linked && teams.some((t) => t.id === linked)) return choose(linked, false);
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
    const nextTab = m && cur !== null && m.round === cur + 1 && tab === NOW ? NOW : m && m.stage.kind === "championship" ? CHAMP : t.flight - 1;
    setTab(nextTab);
    if (m && nextTab !== NOW) {
      const rounds = nextTab === CHAMP ? b.championship : b.flights[nextTab].rounds;
      const k = rounds.findIndex((r) => r.some((x) => x.key === m.key));
      if (k >= 0) setRoundPick((p) => ({ ...p, [nextTab]: k }));
    }
    if (showFinder) {
      const url = new URL(window.location.href);
      url.searchParams.set("team", id);
      window.history.replaceState(null, "", url);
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
    if (showFinder) {
      const url = new URL(window.location.href);
      url.searchParams.delete("team");
      window.history.replaceState(null, "", url);
    }
    if (storageKey) {
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
    }
  }

  const [copied, setCopied] = useState(false);
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // dismissed
    }
  }

  const hasNow = cur !== null && !b.champion && b.all.some((m) => m.round === cur + 1);
  const tabOrder = [...(hasNow ? [NOW] : []), ...b.flights.map((_, i) => i), ...(b.championship.length ? [CHAMP] : [])];

  const pinnedTeam = pinned ? teams.find((t) => t.id === pinned) : undefined;
  const st = pinned ? standing(b, pinned) : null;
  const specs = shootout.rounds;
  const rname = (m: Match) => specs[m.round - 1]?.name ?? `Round ${m.round}`;
  // "the winner of Albers / Luthman and Airey / Friedenbach" reads better than a match number.
  const nextOpponent = (m: Match) => {
    const feeder = b.all.find((x) => x.next === m.key && x.top.team?.id !== pinned && x.bottom.team?.id !== pinned && x.winner?.id !== pinned);
    if (feeder?.winner) return teamLong(feeder.winner);
    if (feeder?.top.team && feeder.bottom.team) return `the winner of ${teamShort(feeder.top.team)} and ${teamShort(feeder.bottom.team)}`;
    return feeder ? `the winner of match ${feeder.number}` : "a team still to be decided";
  };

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
                placeholder="Start typing a last name"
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
                          {shootout.flightNames[t.flight - 1]}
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
              <p className="who">
                {teamLong(pinnedTeam)}
                <span>
                  {shootout.flightNames[pinnedTeam.flight - 1]}, draw place {pinnedTeam.seed}
                </span>
              </p>
              <p className="next">
                {st.kind === "champion" && <>Champions. They won the {rname(st.match).toLowerCase()}{st.match.result ? ` ${resultText(st.match.result)}` : ""}.</>}
                {st.kind === "out" && (
                  <>
                    Knocked out in the {rname(st.match).toLowerCase()} by {teamShort(st.by)}
                    {st.match.result ? `, ${resultText(st.match.result)}` : ""}.
                  </>
                )}
                {st.kind === "playing" && (
                  <>
                    Next: <b>{teamLong(st.against)}</b> in the {rname(st.match).toLowerCase()}
                    {specs[st.match.round - 1]?.endsOn ? <>, to be played by <b>{longDate(specs[st.match.round - 1].endsOn)}</b></> : ""}.
                  </>
                )}
                {st.kind === "waiting" && (
                  <>
                    Through to the {rname(st.match).toLowerCase()}. They’ll play {nextOpponent(st.match)}
                    {specs[st.match.round - 1]?.endsOn ? `, by ${longDate(specs[st.match.round - 1].endsOn)}` : ""}.
                  </>
                )}
              </p>
              <div className="acts">
                {(st.kind === "playing" || st.kind === "waiting") && specs[st.match.round - 1]?.endsOn && (
                  <button
                    type="button"
                    className="sho-link"
                    onClick={() =>
                      downloadDeadline(
                        specs[st.match.round - 1].endsOn!,
                        st.kind === "playing"
                          ? `Shootout ${rname(st.match).toLowerCase()}: ${teamShort(pinnedTeam)} v ${teamShort(st.against)}`
                          : `Shootout ${rname(st.match).toLowerCase()}: ${teamShort(pinnedTeam)}`,
                        window.location.href,
                      )
                    }
                  >
                    Add to calendar
                  </button>
                )}
                <button type="button" className="sho-link" onClick={share}>
                  {copied ? "Link copied" : "Share this"}
                </button>
                <button type="button" className="sho-link" onClick={forget}>
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div
        className="sho-tabs"
        role="tablist"
        aria-label="Bracket views"
        style={{ marginTop: showFinder ? 28 : 0 }}
        onKeyDown={(e) => {
          const i = tabOrder.indexOf(tab);
          const go = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabOrder.length - 1 : null;
          if (go === null) return;
          e.preventDefault();
          const next = tabOrder[(go + tabOrder.length) % tabOrder.length];
          setTab(next);
          (e.currentTarget.querySelector(`[data-tab="${next}"]`) as HTMLButtonElement | null)?.focus();
        }}
      >
        {tabOrder.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            data-tab={t}
            className="sho-tab"
            aria-selected={tab === t}
            tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)}
          >
            {t === NOW ? "This round" : t === CHAMP ? "Championship" : b.flights[t].name}
          </button>
        ))}
        {tabsExtra && <span className="sho-tabs-extra">{tabsExtra}</span>}
      </div>

      <div ref={viewRef} key={tab} className={`sho-view${seen ? " is-in" : ""}`}>
      {tab === NOW && cur !== null && (
        <RoundBoard b={b} round={cur + 1} specs={specs} flightNames={shootout.flightNames} today={today} hl={hl} onPick={onPick} />
      )}

      {stageRounds.length > 0 && (
        <>
          <Tree
            rounds={stageRounds}
            specs={specs}
            winnerLabel={tab === CHAMP || b.championship.length === 0 ? "Champions" : `${b.flights[tab].name} winner`}
            winner={tab === CHAMP ? b.champion : b.flights[tab].winner}
            current={b.champion ? null : cur}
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
    </div>
  );
}

/**
 * Every flight and the Championship as full trees, one per printed page —
 * the sheet the shop pins on the board. Hidden on screen (shootout.css).
 */
export function PrintBracket({
  shootout,
  teams,
  results,
  today,
  title,
}: Omit<BracketExplorerProps, "storageKey" | "showFinder" | "onPick" | "tabsExtra"> & { title: string }) {
  const b = useMemo(() => buildBracket(teams, results, shootout), [teams, results, shootout]);
  const cur = currentRound(shootout.rounds, today)?.index ?? null;
  const stages = [
    ...b.flights.map((f) => ({ name: f.name, rounds: f.rounds, winner: f.winner, label: b.championship.length ? `${f.name} winner` : "Champions" })),
    ...(b.championship.length ? [{ name: "Championship", rounds: b.championship, winner: b.champion, label: "Champions" }] : []),
  ];
  return (
    <div className="sho-print" aria-hidden>
      {stages.map((st) => (
        <section key={st.name} className="sho-print-page">
          <header>
            {/* eslint-disable-next-line @next/next/no-img-element -- printed only; a plain image is fine */}
            <img src="/brand/pasatiempo-logo-1929.png" alt="" width={34} height={59} />
            <div>
              <h2>{title}</h2>
              <p>
                {st.name}. Printed {longDate(today)}.
              </p>
            </div>
          </header>
          <Tree rounds={st.rounds} specs={shootout.rounds} winnerLabel={st.label} winner={st.winner} current={cur} today={today} hl={null} onHover={() => {}} />
        </section>
      ))}
    </div>
  );
}

/** "Print the bracket" — opens the browser's print dialog on the sheet above. */
export function PrintButton() {
  return (
    <button type="button" className="sho-link sho-print-btn" onClick={() => window.print()}>
      Print the bracket
    </button>
  );
}
