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

// The bracket you can explore: find your team and follow its path. Two views:
// the whole draw as one left-to-right bracket (DrawTree), and a match list of
// one round at a time, which phones open on. The staff screens use the same
// component with onPick, which turns each playable match into a button.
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

/**
 * The whole draw as one bracket, read left to right: every first-round match
 * in the first column — Flight 1's above Flight 2's — then each round after,
 * the flight finals meeting in the Championship, the champions at the end.
 * A rail down the left names the flights. Works for one, two or four flights
 * alike (each round is just the flights' matches stacked in order). Where the
 * columns don't fit, the later rounds scroll sideways; round one never moves.
 */
function DrawTree({
  b,
  specs,
  flightNames,
  current,
  today,
  hl,
  onHover,
  onPick,
}: {
  b: Bracket;
  specs: RoundSpec[];
  flightNames: string[];
  current: number | null;
  today: string;
  hl: string | null;
  onHover: (id: string | null) => void;
  onPick?: (m: Match) => void;
}) {
  const rounds: Match[][] = [
    ...Array.from({ length: b.flightRounds }, (_, r) => b.flights.flatMap((f) => f.rounds[r])),
    ...b.championship,
  ];
  const rail = b.flights.length > 1;
  const scroller = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScrolls(el.scrollWidth > el.clientWidth + 4));
    ro.observe(el);
    // The schedule in the header follows this scroller (RailScroller).
    window.dispatchEvent(new Event("sho:draw-ready"));
    return () => ro.disconnect();
  }, []);

  const wins = (m: Match | undefined) => !!hl && m?.winner?.id === hl;
  const inIt = (m: Match) => !!hl && (m.top.team?.id === hl || m.bottom.team?.id === hl);
  const cell = (m: Match, r: number) => (
    <div key={m.key} className={`sho-cell has-out${r > 0 ? " has-in" : ""}${wins(m) ? " lit" : ""}${r > 0 && inIt(m) ? " lit-in" : ""}`}>
      <MatchCard match={m} round={specs[m.round - 1]} today={today} hl={hl} onHover={onHover} onPick={onPick} />
    </div>
  );
  const head = (r: number) => {
    const spec = specs[rounds[r][0].round - 1];
    const done = rounds[r].every((m) => m.status !== "ready" && m.status !== "waiting");
    const isCur = current === rounds[r][0].round - 1;
    return (
      <div className={`sho-col-head${isCur ? " is-current" : done ? " is-done" : ""}`}>
        <div className="r">{spec?.name ?? `Round ${rounds[r][0].round}`}</div>
        <div className="d">{spec ? windowLabel(spec.startsOn, spec.endsOn) : ""}</div>
      </div>
    );
  };
  const champion = b.champion;

  return (
    <>
      {scrolls && <p className="sho-swipe">Swipe sideways for the later rounds</p>}
      <div ref={scroller} className={`sho-tree-scroll sho-draw-scroll${rail ? " has-rail" : ""}`} onMouseLeave={() => onHover(null)}>
        <div
          className="sho-tree sho-draw"
          style={{
            // Round one always carries names, so it gets the most room.
            gridTemplateColumns: `${rail ? "26px " : ""}minmax(184px, 1.25fr) repeat(${rounds.length - 1}, minmax(168px, 1fr)) minmax(136px, 0.8fr)`,
            maxWidth: rounds.length * 280 + 200,
          }}
        >
          {rail && (
            <div className="sho-col sho-draw-rail" aria-hidden>
              <div className="sho-col-head">
                <div className="r">&nbsp;</div>
                <div className="d">&nbsp;</div>
              </div>
              <div className="sho-col-body">
                {b.flights.map((f) => (
                  <div key={f.flight} className="sho-draw-flight">
                    <span>{flightNames[f.flight - 1]}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {rounds.map((round, r) => {
            const pairs: Match[][] = [];
            if (round.length > 1) for (let i = 0; i < round.length; i += 2) pairs.push([round[i], round[i + 1]]);
            return (
              <div className="sho-col" key={r} style={{ "--c": r } as React.CSSProperties}>
                {head(r)}
                <div className="sho-col-body">
                  {round.length === 1
                    ? cell(round[0], r)
                    : pairs.map(([x, y]) => (
                        <div key={x.key} className={`sho-pair${wins(x) ? " lit-top" : wins(y) ? " lit-bottom" : ""}`}>
                          {cell(x, r)}
                          {cell(y, r)}
                        </div>
                      ))}
                </div>
              </div>
            );
          })}
          <div className="sho-col sho-col-end" style={{ "--c": rounds.length } as React.CSSProperties}>
            <div className="sho-col-head ghost">
              <div className="r">Champions</div>
              <div className="d">&nbsp;</div>
            </div>
            <div className="sho-col-body">
              <div className={`sho-cell has-in${champion && hl === champion.id ? " lit-in" : ""}`}>
                <div className={`sho-winner${champion ? "" : " is-pending"}`}>
                  <Trophy />
                  <div className="lbl">Champions</div>
                  <div className="who">{champion ? teamShort(champion) : "To be decided"}</div>
                  {champion && <div className="full">{teamLong(champion)}</div>}
                </div>
              </div>
            </div>
          </div>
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
  // A round tapped in the header's schedule opens that round in the match list.
  useEffect(() => {
    const go = (e: Event) => {
      const i = (e as CustomEvent<number>).detail;
      if (typeof i === "number" && i >= 0 && i < shootout.rounds.length) setListRound(i + 1);
    };
    window.addEventListener("sho:round", go);
    return () => window.removeEventListener("sho:round", go);
  }, [shootout.rounds.length]);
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
        {tab === "bracket" && (
          <DrawTree
            b={b}
            specs={specs}
            flightNames={shootout.flightNames}
            current={b.champion ? null : cur}
            today={today}
            hl={hl}
            onHover={setHover}
            onPick={onPick}
          />
        )}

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
