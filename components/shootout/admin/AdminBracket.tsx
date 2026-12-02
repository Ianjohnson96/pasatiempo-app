"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { buildBracket, currentRound, teamLong, teamShort, type Match } from "@/lib/shootout/bracket";
import { monthDay } from "@/lib/shootout/format";
import { clearResult } from "@/lib/shootout/actions";
import type { Result, Shootout, Team } from "@/lib/shootout/types";
import BracketExplorer from "../BracketExplorer";
import ResultDialog from "./ResultDialog";

// The staff bracket screen, built around the counter: someone hands in a
// scorecard, the shop types either team's name and enters the result. Below
// that, every match still waiting on a result (past-deadline ones first),
// then the full bracket — any match with both teams known opens the result.

export default function AdminBracket({
  shootout: s,
  teams,
  results,
  today,
  isAdmin,
}: {
  shootout: Shootout;
  teams: Team[];
  results: Result[];
  today: string;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const [q, setQ] = useState("");
  const b = useMemo(() => buildBracket(teams, results, s), [teams, results, s]);
  const cur = currentRound(s.rounds, today);
  const match = picked ? (b.byKey.get(picked) ?? null) : null;

  const deadline = (m: Match) => s.rounds[m.round - 1]?.endsOn ?? null;
  const late = (m: Match) => {
    const d = deadline(m);
    return !!d && today > d;
  };
  const where = (m: Match) =>
    m.stage.kind === "championship" ? "Championship" : `${s.flightNames[m.stage.flight - 1]}, ${(s.rounds[m.round - 1]?.name ?? `round ${m.round}`).toLowerCase()}`;

  const todo = b.all
    .filter((m) => m.status === "ready")
    .sort((x, y) => Number(late(y)) - Number(late(x)) || x.round - y.round || x.key.localeCompare(y.key));
  const lateCount = todo.filter(late).length;

  // Search: each matching team's match that can take a result now, else its last one.
  const found = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    const hits = teams.filter((x) => x.players.some((p) => p.last.toLowerCase().startsWith(t) || `${p.first} ${p.last}`.toLowerCase().includes(t)));
    const out: { team: Team; match: Match | null }[] = [];
    for (const team of hits.slice(0, 6)) {
      const mine = b.all.filter((m) => (m.status === "ready" || m.status === "decided") && (m.top.team?.id === team.id || m.bottom.team?.id === team.id));
      out.push({ team, match: mine.find((m) => m.status === "ready") ?? mine[mine.length - 1] ?? null });
    }
    return out;
  }, [q, teams, b]);

  function show(t: { msg: string; undo?: () => void }) {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(t);
    toastTimer.current = window.setTimeout(() => setToast(null), t.undo ? 8000 : 4000);
  }

  function done(msg: string, saved?: { key: string; wasNew: boolean }) {
    setPicked(null);
    setQ("");
    router.refresh();
    show({
      msg,
      undo: saved?.wasNew
        ? async () => {
            setToast(null);
            const r = await clearResult(s.id, saved.key);
            router.refresh();
            show({ msg: r.ok ? "Result removed." : r.error });
          }
        : undefined,
    });
  }

  if (!teams.length)
    return (
      <div className="sho-panel">
        <h2>No teams yet</h2>
        <p className="lead">The bracket fills in once the draw is entered.</p>
        {isAdmin ? (
          <Link className="btn" href={`/admin/shootout/${s.id}/teams`}>
            Enter the teams
          </Link>
        ) : (
          <p className="lead">Ask a Shootout admin to enter the draw.</p>
        )}
      </div>
    );

  const row = (m: Match, team?: Team) => {
    const a = m.top.team!;
    const z = m.bottom.team!;
    const decided = m.status === "decided";
    return (
      <button type="button" key={m.key + (team?.id ?? "")} className="sho-row" onClick={() => setPicked(m.key)}>
        <span className="where">
          {where(m)}, match {m.number}
        </span>
        <span className="teams">
          <span className={decided && m.winner?.id === a.id ? "w" : ""}>{teamShort(a)}</span>
          <span className="v">v</span>
          <span className={decided && m.winner?.id === z.id ? "w" : ""}>{teamShort(z)}</span>
        </span>
        <span className={`when${!decided && late(m) ? " late" : ""}`}>
          {decided
            ? `Recorded${m.result?.score ? `: ${m.result.score}` : ""}`
            : late(m)
              ? `Past the deadline (${monthDay(deadline(m))})`
              : deadline(m)
                ? `Due ${monthDay(deadline(m))}`
                : ""}
        </span>
        <span className="go">{decided ? "Change" : "Enter result"}</span>
      </button>
    );
  };

  return (
    <>
      <section className="sho-panel">
        <h2>Enter a result</h2>
        <p className="lead">Type a last name from the scorecard.</p>
        <input
          type="search"
          className="sho-find"
          placeholder="e.g. Doyle"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Find a team by last name"
          autoComplete="off"
        />
        {q.trim().length >= 2 && (
          <div className="sho-rows" style={{ marginTop: 10 }}>
            {found.length === 0 && <p className="lead" style={{ margin: "6px 0 0" }}>No team with that name in this Shootout.</p>}
            {found.map(({ team, match: m }) =>
              m ? (
                row(m, team)
              ) : (
                <p key={team.id} className="sho-row-note">
                  {teamLong(team)} have no match to record yet. Their opponent hasn’t been decided.
                </p>
              ),
            )}
          </div>
        )}
      </section>

      <section className="sho-panel">
        <h2>
          Waiting on a result <span className="count">{todo.length}</span>
        </h2>
        <p className="lead">
          {todo.length
            ? `${lateCount ? `${lateCount} past the deadline, shown first. ` : ""}${cur && s.rounds[cur.index] ? `${s.rounds[cur.index].name} due ${monthDay(s.rounds[cur.index].endsOn)}.` : ""}`
            : b.champion
              ? `The Shootout is complete. ${teamLong(b.champion)} are the champions.`
              : "Nothing to record. Matches appear here once both teams are known."}
        </p>
        {todo.length > 0 && <div className="sho-rows">{todo.map((m) => row(m))}</div>}
      </section>

      <section className="sho-panel" style={{ overflow: "hidden" }}>
        <h2>Bracket</h2>
        <p className="lead">Click any match with both teams to enter or change its result.</p>
        <BracketExplorer shootout={s} teams={teams} results={results} today={today} showFinder={false} onPick={(m: Match) => setPicked(m.key)} />
      </section>

      {match && (
        <ResultDialog
          key={match.key}
          shootout={s}
          bracket={b}
          match={match}
          today={today}
          onClose={() => setPicked(null)}
          onDone={(msg) => done(msg, { key: match.key, wasNew: match.status === "ready" })}
        />
      )}
      {toast && (
        <div className="sho-toast" role="status">
          {toast.msg}
          {toast.undo && (
            <button type="button" className="sho-toast-undo" onClick={toast.undo}>
              Undo
            </button>
          )}
        </div>
      )}
    </>
  );
}
