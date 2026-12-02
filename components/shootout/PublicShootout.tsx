import Image from "next/image";
import Link from "next/link";
import { buildBracket, currentRound, progress, teamLong, teamShort, type Bracket, type Match } from "@/lib/shootout/bracket";
import { clubToday, daysBetween, longDate, monthDay, parseRules, resultText, shortDate } from "@/lib/shootout/format";
import { SEASON_LABEL, type Result, type RoundSpec, type Shootout, type Team } from "@/lib/shootout/types";
import BracketExplorer, { PrintBracket, PrintButton } from "./BracketExplorer";

// The public Shootout page (/shootout and /shootout/<slug>). Markup only:
// app/shootout/* fetches the data and passes it in — teams already stripped
// of email addresses (lib/shootout/data.ts publicTeams).
//
// A member arrives with one question — who do I play, and by when? — so the
// page answers that first: one plain sentence about the round that's on, the
// team finder, then this round's matches. The full tree, results, schedule
// and rules follow for anyone who wants them.

export interface PastShootout {
  slug: string;
  name: string;
  season: Shootout["season"];
  seasonLabel: string;
  champion: Team | null;
  current: boolean;
}

export interface PublicShootoutProps {
  shootout: Shootout;
  teams: Team[];
  results: Result[];
  today: string;
  others: PastShootout[];
}

function stageName(s: Shootout, m: Match): string {
  return m.stage.kind === "championship" ? "Championship" : s.flightNames[m.stage.flight - 1];
}

/** The one sentence at the top: where the Shootout is, in words. */
function statusLine(b: Bracket, rounds: RoundSpec[], today: string, cur: ReturnType<typeof currentRound>): { lead: string; detail: string } {
  if (b.champion) return { lead: `${teamLong(b.champion)} are the champions.`, detail: "Thanks to every team that played." };
  if (!cur) return { lead: "The draw is set.", detail: "Round dates are on their way." };
  const r = rounds[cur.index];
  const p = progress(b, cur.index + 1);
  const left = p.total - p.decided;
  const played = p.total ? `${p.decided} of ${p.total} ${p.total === 1 ? "match" : "matches"} played.` : "";
  if (cur.phase === "before")
    return { lead: `${r.name} starts ${longDate(r.startsOn)}.`, detail: r.endsOn ? `Matches are to be played by ${longDate(r.endsOn)}.` : "" };
  if (cur.phase === "after") return { lead: `${r.name}: the deadline has passed.`, detail: played };
  if (!r.endsOn) return { lead: `${r.name} is being played now.`, detail: played };
  const days = daysBetween(today, r.endsOn);
  const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `by ${longDate(r.endsOn)}`;
  return {
    lead: `${r.name}: play your match ${when}.`,
    detail: `${played}${left > 0 && days > 1 ? ` ${days} days left.` : ""}`.trim(),
  };
}

export default function PublicShootout({ shootout: s, teams, results, today, others }: PublicShootoutProps) {
  const b = buildBracket(teams, results, s);
  const cur = currentRound(s.rounds, today);
  const status = statusLine(b, s.rounds, today, cur);
  const rules = parseRules(s.rules);
  const past = others.filter((o) => !o.current);

  const recent = b.all
    .filter((m) => m.status === "decided")
    .sort((x, y) => (y.result?.decidedAt ?? "").localeCompare(x.result?.decidedAt ?? ""))
    .slice(0, 8);

  return (
    <div className="sho-page">
      <header className="sho-mast">
        <div className="sho-mast-inner">
          <div className="sho-mast-top">
            <Link href="/shootout" className="sho-mast-brand" aria-label="Pasatiempo Men’s Club Shootout">
              <Image src="/brand/pasatiempo-logo-1929-reverse.png" alt="" width={34} height={59} priority />
              {/* The club's own brush-script wordmark (CLAUDE.md): never a substitute typeface. */}
              <Image src="/invitational/img/wordmark-pasatiempo.svg" alt="Pasatiempo" className="sho-wordmark" width={168} height={43} unoptimized priority />
            </Link>
            <nav className="sho-mast-nav" aria-label="On this page">
              <a href="#bracket">Bracket</a>
              <a href="#results">Results</a>
              <a href="#schedule">Schedule</a>
              {rules.length > 0 && <a href="#rules">Rules</a>}
              {past.length > 0 && <a href="#champions">Past champions</a>}
            </nav>
          </div>

          <div className="sho-mast-body">
            <div>
              <h1 className="sho-h1">
                Men’s Club {SEASON_LABEL[s.season]} Shootout <span className="yr">{s.seasonLabel}</span>
              </h1>
              <p className="sho-format">
                {s.format}
                {teams.length > 0 && `, ${teams.length} teams in ${s.flightNames.length === 1 ? "one flight" : `${s.flightNames.length} flights`}`}
              </p>
              <p className="sho-status">
                <strong>{status.lead}</strong> {status.detail}
              </p>
            </div>
            <div className="sho-mast-photo" aria-hidden>
              <Image src="/invitational/img/event/event-handshake-green-1000.webp" alt="" fill sizes="(max-width: 900px) 0px, 380px" priority />
            </div>
          </div>
        </div>
      </header>

      <main className="sho-main">
        <section id="bracket" className="sho-bracket-sec">
          {teams.length ? (
            <BracketExplorer
              shootout={{ flightNames: s.flightNames, flightSize: s.flightSize, rounds: s.rounds }}
              teams={teams}
              results={results}
              today={today}
              storageKey={`shootout:${s.slug}:team`}
              tabsExtra={<PrintButton />}
            />
          ) : (
            <div className="sho-empty">The draw goes up here once entries close.</div>
          )}
        </section>

        <div className="sho-two">
          <section id="results" className="sho-section">
            <h2 className="sho-h2">Latest results</h2>
            {recent.length ? (
              <ol className="sho-feed">
                {recent.map((m) => (
                  <li key={m.key}>
                    <span className="when">
                      {monthDay(m.result?.playedOn ?? (m.result?.decidedAt ? clubToday(new Date(m.result.decidedAt)) : null)) || ""}
                    </span>
                    <span className="what">
                      <b>{teamShort(m.winner!)}</b> beat {teamShort(m.loser!)} <span className="score">{m.result ? resultText(m.result) : ""}</span>
                      <span className="ctx">
                        {s.rounds[m.round - 1]?.name ?? `Round ${m.round}`}, {stageName(s, m)}
                        {m.result?.note ? `. ${m.result.note}` : ""}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="sho-empty">
                No results yet.
                {s.rounds[0]?.endsOn ? ` First-round matches are due by ${shortDate(s.rounds[0].endsOn)}.` : ""}
              </p>
            )}
          </section>

          <section id="schedule" className="sho-section">
            <h2 className="sho-h2">Schedule</h2>
            <ol className="sho-sched">
              {s.rounds.map((r, i) => {
                const p = progress(b, i + 1);
                const done = p.total > 0 && p.decided === p.total;
                const now = !b.champion && cur?.index === i && cur.phase !== "before";
                return (
                  <li key={i} className={done ? "done" : now ? "now" : ""} aria-current={now ? "step" : undefined}>
                    <span className="r">{r.name}</span>
                    <span className="d">
                      {r.startsOn && r.endsOn ? `${shortDate(r.startsOn)} to ${shortDate(r.endsOn)}` : r.endsOn ? `By ${shortDate(r.endsOn)}` : "Dates to come"}
                    </span>
                    <span className="p">{done ? "Complete" : now ? `On now, ${p.decided} of ${p.total} played` : ""}</span>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>

        {rules.length > 0 && (
          <section id="rules" className="sho-section">
            <h2 className="sho-h2">Format and rules</h2>
            <div className="sho-rules">
              {rules.map((blk, i) =>
                blk.kind === "h" ? (
                  <h3 key={i}>{blk.text}</h3>
                ) : blk.kind === "p" ? (
                  <p key={i}>{blk.text}</p>
                ) : (
                  <ul key={i}>
                    {blk.items.map((it, k) => (
                      <li key={k}>{it}</li>
                    ))}
                  </ul>
                ),
              )}
            </div>
          </section>
        )}

        {past.length > 0 && (
          <section id="champions" className="sho-section">
            <h2 className="sho-h2">Past champions</h2>
            <ul className="sho-champs">
              {past.map((o) => (
                <li key={o.slug}>
                  <Link href={`/shootout/${o.slug}`}>
                    <span className="s">
                      {SEASON_LABEL[o.season]} {o.seasonLabel}
                    </span>
                    <span className="w">{o.champion ? teamLong(o.champion) : "Still being played"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {teams.length > 0 && (
        <PrintBracket
          shootout={{ flightNames: s.flightNames, flightSize: s.flightSize, rounds: s.rounds }}
          teams={teams}
          results={results}
          today={today}
          title={`Men’s Club ${SEASON_LABEL[s.season]} Shootout ${s.seasonLabel}`}
        />
      )}

      <footer className="sho-foot">
        <div className="sho-foot-inner">
          <Image src="/brand/pasatiempo-logo-1929-reverse.png" alt="" width={30} height={52} />
          <p>
            Pasatiempo Golf Club Men’s Club, Santa Cruz.
            {s.contact && <> {s.contact}</>}
          </p>
        </div>
      </footer>
    </div>
  );
}
