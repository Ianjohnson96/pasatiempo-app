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

type View = "bracket" | "list";

/** One column of a flight, drawn left-to-right, or mirrored for the right-hand flight. */
function FlightColumn({
  round,
  r,
  order,
  mirror,
  specs,
  current,
  today,
  hl,
  onHover,
  onPick,
}: {
  round: Match[];
  r: number;
  order: number;
  mirror: boolean;
  specs: RoundSpec[];
  current: number | null;
  today: string;
  hl: string | null;
  onHover: (id: string | null) => void;
  onPick?: (m: Match) => void;
}) {
  const wins = (m: Match | undefined) => !!hl && m?.winner?.id === hl;
  const inIt = (m: Match) => !!hl && (m.top.team?.id === hl || m.bottom.team?.id === hl);
  const spec = specs[round[0].round - 1];
  const done = round.every((m) => m.status !== "ready" && m.status !== "waiting");
  const isCur = current === round[0].round - 1;
  const cell = (m: Match) => (
    <div key={m.key} className={`sho-cell has-out${r > 0 ? " has-in" : ""}${wins(m) ? " lit" : ""}${r > 0 && inIt(m) ? " lit-in" : ""}`}>
      <MatchCard match={m} round={spec} today={today} hl={hl} onHover={onHover} onPick={onPick} />
    </div>
  );
  const pairs: Match[][] = [];
  if (round.length > 1) for (let i = 0; i < round.length; i += 2) pairs.push([round[i], round[i + 1]]);
  return (
    <div className={`sho-col${mirror ? " is-mirror" : ""}`} style={{ "--c": order } as React.CSSProperties}>
      <div className={`sho-col-head${isCur ? " is-current" : done ? " is-done" : ""}`}>
        <div className="r">{spec?.name ?? `Round ${round[0].round}`}</div>
        <div className="d">{spec ? windowLabel(spec.startsOn, spec.endsOn) : ""}</div>
      </div>
      <div className="sho-col-body">
        {round.length === 1
          ? cell(round[0])
          : pairs.map(([a, b]) => (
              <div key={a.key} className={`sho-pair${wins(a) ? " lit-top" : wins(b) ? " lit-bottom" : ""}`}>
                {cell(a)}
                {cell(b)}
              </div>
            ))}
      </div>
    </div>
  );
}

/**
 * The whole draw at once, the way a tournament bracket is printed: Flight 1
 * from the left, Flight 2 mirrored from the right, the Championship where
 * they meet, the champions above it — scaled to fit the width it's given.
 * Where both sides together would be too small to read (a laptop, a tablet),
 * it shows one flight at a time running into the Championship, with a switch
 * between the flights; on a phone that one flight scrolls sideways.
 */
const READABLE = 0.8;

function FullBracket({
  b,
  specs,
  flightNames,
  current,
  today,
  hl,
  focus,
  onHover,
  onPick,
}: {
  b: Bracket;
  specs: RoundSpec[];
  flightNames: string[];
  current: number | null;
  today: string;
  hl: string | null;
  /** The flight of the team being followed, shown first when only one fits. */
  focus: number | null;
  onHover: (id: string | null) => void;
  onPick?: (m: Match) => void;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ both: boolean; scale: number; x: number; height: number; width: number; scroll: boolean } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const shown = picked ?? focus ?? 0;
  useEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const measure = () => {
      const side = (i.querySelector(".sho-full-side") as HTMLElement | null)?.offsetWidth ?? 0;
      const center = (i.querySelector(".sho-full-center") as HTMLElement | null)?.offsetWidth ?? 0;
      const gap = parseFloat(getComputedStyle(i).columnGap) || 0;
      const room = o.clientWidth;
      const bothW = 2 * side + center + 2 * gap;
      const oneW = side + center + gap;
      const sBoth = room / bothW;
      const sOne = room / oneW;
      const both = sBoth >= READABLE;
      const s = both ? sBoth : sOne;
      const scroll = !both && s < READABLE;
      const scale = scroll ? 0.86 : Math.min(1, s);
      const width = (both ? bothW : oneW) * scale;
      setFit({ both, scale, x: scroll ? 0 : Math.max(0, (room - width) / 2), height: i.offsetHeight * scale, width: i.offsetWidth, scroll });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    return () => ro.disconnect();
  }, [b, shown]);

  const final = b.championship[b.championship.length - 1]?.[0];
  const champSpec = final ? specs[final.round - 1] : undefined;
  const lit = (fi: number) => !!hl && b.flights[fi]?.winner?.id === hl;
  const both = fit?.both ?? true;
  const n = b.flights[0].rounds.length;

  const sideOf = (fi: number, mirror: boolean) => {
    const f = b.flights[fi];
    const rounds = mirror ? [...f.rounds].reverse() : f.rounds;
    return (
      <div className="sho-full-side" key={`side-${fi}-${mirror}`}>
        <p className={`sho-full-flight${mirror ? " is-right" : ""}`}>{flightNames[fi]}</p>
        <div className={`sho-tree sho-full-tree${mirror ? " is-mirror" : ""}`}>
          {rounds.map((round) => {
            const r = round[0].stageRound - 1;
            return (
              <FlightColumn key={r} round={round} r={r} order={r} mirror={mirror} specs={specs} current={current} today={today} hl={hl} onHover={onHover} onPick={onPick} />
            );
          })}
        </div>
      </div>
    );
  };

  const leftFlight = both ? 0 : shown;
  return (
    <>
      {fit && !both && (
        <div className="sho-full-bar" style={{ paddingLeft: fit.x }}>
          <div className="sho-seg" role="group" aria-label="Flight">
            {flightNames.slice(0, 2).map((name, fi) => (
              <button key={fi} type="button" className="sho-seg-btn" aria-pressed={shown === fi} onClick={() => setPicked(fi)}>
                {name}
              </button>
            ))}
          </div>
          {fit.scroll && <span className="sho-swipe">Swipe sideways for the later rounds</span>}
        </div>
      )}
      <div
        ref={outer}
        className={`sho-full-fit${fit?.scroll ? " is-scroll" : ""}`}
        style={{ height: fit ? fit.height + (fit.scroll ? 12 : 0) : undefined }}
        onMouseLeave={() => onHover(null)}
      >
        <div
          ref={inner}
          className="sho-full"
          style={{
            transform: fit ? `translateX(${fit.x}px) scale(${fit.scale})` : undefined,
            visibility: fit ? "visible" : "hidden",
            // While scrolling, the scaled width is what the scroller should see.
            marginRight: fit?.scroll ? -fit.width * (1 - fit.scale) : undefined,
          }}
        >
          {sideOf(leftFlight, false)}

          <div className="sho-col sho-full-center" style={{ "--c": n } as React.CSSProperties}>
            <div className={`sho-col-head${current === (final ? final.round - 1 : -1) ? " is-current" : ""}`}>
              <div className="r">Championship</div>
              <div className="d">{champSpec ? windowLabel(champSpec.startsOn, champSpec.endsOn) : ""}</div>
            </div>
            <div className="sho-col-body">
              {final && (
                <div className={`sho-cell has-in${both ? " has-in-r" : ""}${lit(leftFlight) ? " lit-in" : ""}${both && lit(1) ? " lit-in-r" : ""}`}>
                  <div className="sho-full-final">
                    <div className={`sho-winner${b.champion ? "" : " is-pending"}`}>
                      <Trophy />
                      <div className="lbl">Champions</div>
                      <div className="who">{b.champion ? teamShort(b.champion) : "To be decided"}</div>
                      {b.champion && <div className="full">{teamLong(b.champion)}</div>}
                    </div>
                    <MatchCard match={final} round={champSpec} today={today} hl={hl} onHover={onHover} onPick={onPick} />
                  </div>
                </div>
              )}
            </div>
          </div>

          {both && sideOf(1, true)}
        </div>
      </div>
    </>
  );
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

/** The round the match list opens on: the one in play, else the earliest still being played. */
function defaultListRound(b: Bracket, cur: number | null): number {
  if (cur !== null && b.all.some((m) => m.round === cur + 1)) return cur + 1;
  const open = b.all.find((m) => m.status === "ready");
  return open ? open.round : b.totalRounds;
}

export default function BracketExplorer({ shootout, teams, results, today, storageKey, showFinder = true, onPick, tabsExtra }: BracketExplorerProps) {
  const b = useMemo(() => buildBracket(teams, results, shootout), [teams, results, shootout]);
  const cur = useMemo(() => currentRound(shootout.rounds, today)?.index ?? null, [shootout.rounds, today]);
  const [tab, setTab] = useState<View>("bracket");
  const [listRound, setListRound] = useState(() => defaultListRound(b, cur));
  // A phone opens on the match list; the whole bracket is there to swipe around.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (window.matchMedia("(max-width: 760px)").matches) setTab("list");
    });
    return () => cancelAnimationFrame(id);
  }, []);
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
  const pinnedFlight = useMemo(() => {
    const t = pinned ? teams.find((x) => x.id === pinned) : null;
    return t ? t.flight - 1 : null;
  }, [pinned, teams]);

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
    // In the match list, open the round of the team's match.
    if (m) setListRound(m.round);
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

  const tabOrder: View[] = ["bracket", "list"];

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
            {t === "bracket" ? "Bracket" : "Match list"}
          </button>
        ))}
        {tabsExtra && <span className="sho-tabs-extra">{tabsExtra}</span>}
      </div>

      <div ref={viewRef} key={tab} className={`sho-view${seen ? " is-in" : ""}`}>
        {tab === "bracket" &&
          (b.flights.length === 2 ? (
            <FullBracket
              b={b}
              specs={specs}
              flightNames={shootout.flightNames}
              current={b.champion ? null : cur}
              today={today}
              hl={hl}
              focus={pinnedFlight}
              onHover={setHover}
              onPick={onPick}
            />
          ) : (
            // One flight, or four: each flight's tree, then the Championship's.
            <div className="sho-stack">
              {[...b.flights.map((f) => ({ key: `f${f.flight}`, name: f.name, rounds: f.rounds, winner: f.winner })), ...(b.championship.length ? [{ key: "c", name: "Championship", rounds: b.championship, winner: b.champion }] : [])].map((st) => (
                <section key={st.key}>
                  {b.flights.length > 1 && <p className="sho-full-flight">{st.name}</p>}
                  <Tree
                    rounds={st.rounds}
                    specs={specs}
                    winnerLabel={st.key === "c" || b.championship.length === 0 ? "Champions" : `${st.name} winner`}
                    winner={st.winner}
                    current={b.champion ? null : cur}
                    today={today}
                    hl={hl}
                    onHover={setHover}
                    onPick={onPick}
                  />
                </section>
              ))}
            </div>
          ))}

        {tab === "list" && (
          <>
            <div className="sho-rounds" role="group" aria-label="Round">
              {specs.map((r, i) => (
                <button key={i} type="button" className="sho-chip" aria-pressed={listRound === i + 1} onClick={() => setListRound(i + 1)}>
                  {r.name}
                  {cur === i && !b.champion ? <span className="dot" aria-label="(in play)" /> : null}
                </button>
              ))}
            </div>
            <RoundBoard b={b} round={listRound} specs={specs} flightNames={shootout.flightNames} today={today} hl={hl} onPick={onPick} />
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
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <path d="M7 9V3h10v6M7 17H4v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6h-3" />
        <path d="M7 14h10v7H7z" />
      </svg>
      Print the bracket
    </button>
  );
}
