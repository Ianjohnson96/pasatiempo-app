"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { buildBracket, currentRound, teamShort, type Match } from "@/lib/shootout/bracket";
import type { Result, Shootout, Team } from "@/lib/shootout/types";
import BracketExplorer from "../BracketExplorer";
import MatchCard from "../MatchCard";
import ResultDialog from "./ResultDialog";

// The bracket on the staff side: the matches waiting on a result first (the
// shop's to-do list), then the full bracket. Any match with both teams known
// opens the result dialog.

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
  const [toast, setToast] = useState<string | null>(null);
  const b = useMemo(() => buildBracket(teams, results, s), [teams, results, s]);
  const cur = currentRound(s.rounds, today);
  const match = picked ? (b.byKey.get(picked) ?? null) : null;

  const todo = b.all
    .filter((m) => m.status === "ready")
    .sort((x, y) => x.round - y.round || x.key.localeCompare(y.key));
  const late = todo.filter((m) => {
    const end = s.rounds[m.round - 1]?.endsOn;
    return end && today > end;
  }).length;

  function done(msg: string) {
    setPicked(null);
    setToast(msg);
    router.refresh();
    window.setTimeout(() => setToast(null), 4200);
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

  return (
    <>
      <div className="sho-panel">
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <h2>Waiting on a result</h2>
          <span className="lead" style={{ margin: 0 }}>
            {todo.length ? `${todo.length} match${todo.length === 1 ? "" : "es"} ready to record` : "Nothing waiting"}
            {late ? ` · ${late} past the deadline` : ""}
            {cur && s.rounds[cur.index] ? ` · now: ${s.rounds[cur.index].name}` : ""}
          </span>
        </div>
        {todo.length > 0 ? (
          <div className="sho-todo" style={{ marginTop: 12 }}>
            {todo.map((m) => (
              <MatchCard
                key={m.key}
                match={m}
                round={s.rounds[m.round - 1]}
                today={today}
                hl={null}
                stage={m.stage.kind === "flight" && s.flightNames.length > 1 ? s.flightNames[m.stage.flight - 1] : undefined}
                onPick={(x) => setPicked(x.key)}
              />
            ))}
          </div>
        ) : (
          <p className="lead" style={{ marginTop: 8 }}>
            {b.champion ? `The Shootout is complete — ${teamShort(b.champion)} are the champions.` : "Matches appear here as soon as both teams are known."}
          </p>
        )}
      </div>

      <div className="sho-panel" style={{ overflow: "hidden" }}>
        <BracketExplorer
          shootout={s}
          teams={teams}
          results={results}
          today={today}
          showFinder={false}
          onPick={(m: Match) => setPicked(m.key)}
        />
      </div>

      {match && (
        <ResultDialog
          key={match.key}
          shootout={s}
          bracket={b}
          match={match}
          today={today}
          onClose={() => setPicked(null)}
          onDone={done}
        />
      )}
      {toast && (
        <div className="sho-toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
