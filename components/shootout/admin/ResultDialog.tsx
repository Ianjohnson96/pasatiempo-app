"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { teamLong, teamShort, type Bracket, type Match } from "@/lib/shootout/bracket";
import { SCORE_CHOICES, normalizeScore } from "@/lib/shootout/format";
import { clearResult, recordResult } from "@/lib/shootout/actions";
import { RESULT_KINDS, RESULT_KIND_LABEL, type ResultKind, type Shootout } from "@/lib/shootout/types";

// Enter or correct one match's result from the scorecard: who won, how, the
// score and the day it was played.

/** How many later results ride on this match's winner (they'd be cleared if it changes). */
function riding(b: Bracket, m: Match): number {
  let n = 0;
  let key = m.next;
  const id = m.winner?.id;
  while (id && key) {
    const next = b.byKey.get(key);
    if (!next || next.status !== "decided" || (next.top.team?.id !== id && next.bottom.team?.id !== id)) break;
    n++;
    if (next.winner?.id !== id) break;
    key = next.next;
  }
  return n;
}

export default function ResultDialog({
  shootout: s,
  bracket: b,
  match: m,
  today,
  onClose,
  onDone,
}: {
  shootout: Shootout;
  bracket: Bracket;
  match: Match;
  today: string;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const r = m.result;
  const [winner, setWinner] = useState<string | null>(r?.winnerId ?? null);
  const [kind, setKind] = useState<ResultKind>(r?.kind ?? "played");
  const [score, setScore] = useState(r?.score ?? "");
  const [playedOn, setPlayedOn] = useState(r?.playedOn ?? today);
  const [note, setNote] = useState(r?.note ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const teams = [m.top.team!, m.bottom.team!];
  const round = s.rounds[m.round - 1]?.name ?? `Round ${m.round}`;
  const stage = m.stage.kind === "championship" ? "Championship" : s.flightNames[m.stage.flight - 1];
  const changing = !!r && winner !== null && winner !== r.winnerId;
  const lost = changing ? riding(b, m) : 0;
  const nextName = m.next ? (s.rounds[m.round]?.name ?? "the next round") : null;
  const custom = score && !SCORE_CHOICES.includes(normalizeScore(score));

  function save() {
    if (!winner) return setErr("Pick the winning team.");
    setErr(null);
    start(async () => {
      const res = await recordResult({ shootoutId: s.id, matchKey: m.key, winnerId: winner, kind, score, playedOn, note });
      if (!res.ok) return setErr(res.error);
      const w = teams.find((t) => t.id === winner)!;
      const cleared =
        (res.value.cleared ? ` ${res.value.cleared} later result${res.value.cleared === 1 ? " was" : "s were"} cleared.` : "") +
        (res.value.emailed ? ` Emailed the players (${res.value.emailed}).` : "");
      onDone(
        nextName ? `Saved. ${teamShort(w)} go through to the ${nextName.toLowerCase()}.${cleared}` : `Saved. ${teamShort(w)} are the champions.${cleared}`,
      );
    });
  }

  function undo() {
    const extra = riding(b, m);
    const msg = extra
      ? `Clear this result? ${extra} later result${extra === 1 ? "" : "s"} that depend on it will be cleared too.`
      : "Clear this result? The match goes back to waiting for a result.";
    if (!window.confirm(msg)) return;
    start(async () => {
      const res = await clearResult(s.id, m.key);
      if (!res.ok) return setErr(res.error);
      onDone("Result cleared.");
    });
  }

  return (
    <dialog ref={ref} className="sho-dialog" onClose={onClose} onCancel={onClose}>
      <div className="sho-dialog-head">
        <div className="k">
          {stage}, {round.toLowerCase()}, match {m.number}
        </div>
        <h2>{r ? "Edit result" : "Enter result"}</h2>
      </div>
      <div className="sho-dialog-body">
        <div>
          <div className="lbl">Winner</div>
          <div className="sho-pick">
            {teams.map((t) => (
              <button key={t.id} type="button" aria-pressed={winner === t.id} onClick={() => setWinner(t.id)}>
                <span className="seed">{t.seed}</span>
                <span>
                  <span className="nm">{teamShort(t)}</span>
                  <br />
                  <span className="full">{teamLong(t)}</span>
                </span>
                <span className="w">Winner</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="lbl">How it was decided</div>
          <div className="sho-segs">
            {RESULT_KINDS.map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
                {RESULT_KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </div>

        {kind === "played" && (
          <div>
            <div className="lbl">Score</div>
            <div className="sho-scores">
              {SCORE_CHOICES.map((c) => (
                <button key={c} type="button" aria-pressed={normalizeScore(score) === c} onClick={() => setScore(c)}>
                  {c}
                </button>
              ))}
            </div>
            <input
              type="text"
              style={{ marginTop: 8 }}
              placeholder="Other score, e.g. 10&8 or 22 holes"
              value={custom ? score : ""}
              onChange={(e) => setScore(e.target.value)}
              aria-label="Other score"
            />
          </div>
        )}

        <div className="sho-grid2">
          <div>
            <div className="lbl">Date played</div>
            <input type="date" value={playedOn} max={today} onChange={(e) => setPlayedOn(e.target.value)} />
          </div>
          <div>
            <div className="lbl">Note for the public page</div>
            <input
              type="text"
              placeholder={kind === "committee" ? "e.g. Advanced on weekend availability" : "Optional"}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>

        {lost > 0 && (
          <div className="sho-warnline">
            Changing the winner clears {lost} later result{lost === 1 ? "" : "s"} that {teamShort(m.winner!)} played after this match.
          </div>
        )}
        {err && <div className="sho-err">{err}</div>}
      </div>
      <div className="sho-dialog-foot">
        {r && (
          <button type="button" className="btn secondary small" onClick={undo} disabled={busy}>
            Clear result
          </button>
        )}
        <span className="spacer" />
        <button type="button" className="btn secondary" onClick={() => ref.current?.close()} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn" onClick={save} disabled={busy || !winner}>
          {busy ? "Saving…" : "Save result"}
        </button>
      </div>
    </dialog>
  );
}
