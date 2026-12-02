"use client";

import { teamLong, teamShort, type Match, type Slot } from "@/lib/shootout/bracket";
import { monthDay, resultBadge, resultText } from "@/lib/shootout/format";
import type { RoundSpec } from "@/lib/shootout/types";

// One match on the bracket: a small header (match number and its state) and
// the two teams, the winner marked in red with the score. On the staff
// screens a match with both teams known is a button that opens the result.

export interface MatchCardProps {
  match: Match;
  round: RoundSpec | undefined;
  today: string;
  /** The team to pick out (searched for, or under the pointer). */
  hl: string | null;
  onHover?: (teamId: string | null) => void;
  onPick?: (m: Match) => void;
  /** Prefix for the match number where matches from several flights sit together ("Flight 2"). */
  stage?: string;
}

function status(m: Match, round: RoundSpec | undefined, today: string): { text: string; cls: string } {
  if (m.status === "decided") {
    return { text: m.result?.playedOn ? `Played ${monthDay(m.result.playedOn)}` : "Decided", cls: "final" };
  }
  if (m.status === "bye") return { text: "Bye", cls: "" };
  if (m.status === "empty") return { text: "", cls: "" };
  const end = round?.endsOn;
  if (m.status === "ready") {
    if (end && today > end) return { text: "Past the deadline", cls: "late" };
    return { text: end ? `Play by ${monthDay(end)}` : "To play", cls: "due" };
  }
  return { text: end ? `By ${monthDay(end)}` : "", cls: "" };
}

function Line({ slot, m, hl, onHover }: { slot: Slot; m: Match; hl: string | null; onHover?: (id: string | null) => void }) {
  const t = slot.team;
  if (!t) {
    if (slot.bye)
      return (
        <div className="sho-line is-bye">
          <span className="seed" />
          <span className="name">Bye</span>
        </div>
      );
    return (
      <div className="sho-line is-tbd">
        <span className="seed" />
        <span className="name">{slot.from ?? "To be decided"}</span>
      </div>
    );
  }
  const win = m.status === "decided" && m.winner?.id === t.id;
  const lose = m.status === "decided" && m.loser?.id === t.id;
  const cls = ["sho-line", win && "is-win", lose && "is-lose", hl === t.id && "is-hl"].filter(Boolean).join(" ");
  return (
    <div className={cls} title={teamLong(t)} onMouseEnter={onHover ? () => onHover(t.id) : undefined}>
      <span className="seed">{t.seed}</span>
      <span className="name">{teamShort(t)}</span>
      {win && m.result && <span className="mark">{resultBadge(m.result)}</span>}
    </div>
  );
}

export default function MatchCard({ match: m, round, today, hl, onHover, onPick, stage }: MatchCardProps) {
  const st = status(m, round, today);
  const lit = !!hl && (m.top.team?.id === hl || m.bottom.team?.id === hl);
  const cls = `sho-match is-${m.status}${lit ? " is-hl" : ""}`;
  const label =
    m.stage.kind === "championship" && !m.next
      ? "Championship"
      : m.stage.kind === "championship"
        ? `Semifinal ${m.number}`
        : `${stage ? `${stage}, match` : "Match"} ${m.number}`;
  const body = (
    <>
      <div className="sho-match-head">
        <span>{label}</span>
        <span className={`st ${st.cls}`}>{st.text}</span>
        {onPick && <span className="sho-match-cta">{m.status === "decided" ? "Change result" : "Enter result"}</span>}
      </div>
      <Line slot={m.top} m={m} hl={hl} onHover={onHover} />
      <Line slot={m.bottom} m={m} hl={hl} onHover={onHover} />
    </>
  );
  const pickable = onPick && (m.status === "ready" || m.status === "decided");
  const aria =
    m.status === "decided" && m.winner && m.loser && m.result
      ? `${label}: ${teamShort(m.winner)} beat ${teamShort(m.loser)} ${resultText(m.result)}`
      : undefined;
  if (pickable)
    return (
      <button type="button" className={cls} onClick={() => onPick(m)} aria-label={aria ? `${aria}. Edit result` : `${label}: enter result`}>
        {body}
      </button>
    );
  return (
    <div className={cls} aria-label={aria}>
      {body}
    </div>
  );
}
