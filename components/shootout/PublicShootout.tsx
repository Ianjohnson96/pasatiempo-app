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
// The page is built like the course's own scoreboard: the aerial at dawn,
// where the Shootout stands in one sentence and on the round rail, then the
// bracket on a deep fairway-green board with the plates of every team. The
// lighter pages below hold the results, the schedule, the rules and the
// champions.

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

/** The sentence under the title: where the Shootout is, in words. */
function statusLine(b: Bracket, rounds: RoundSpec[], today: string, cur: ReturnType<typeof currentRound>): string {
  if (b.champion) return `${teamLong(b.champion)} are the champions.`;
  if (!cur) return "The draw is set. Round dates are on their way.";
  const r = rounds[cur.index];
  if (cur.phase === "before") return `The ${r.name.toLowerCase()} starts ${longDate(r.startsOn)}.`;
  // Matches still unplayed after their own deadline.
  const late = b.all.filter((m) => m.status === "ready" && m.round <= cur.index + 1 && (rounds[m.round - 1]?.endsOn ?? "9") < today).length;
  const behind = late ? ` ${late === 1 ? "One match is" : `${late} matches are`} still to be played.` : "";
  if (cur.phase === "after") return `The ${r.name.toLowerCase()} deadline has passed.${behind}`;
  if (!r.endsOn) return `The ${r.name.toLowerCase()} is being played now.`;
  const days = daysBetween(today, r.endsOn);
  const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `by ${longDate(r.endsOn)}`;
  return `${r.name} matches are to be played ${when}.${behind}`;
}

export default function PublicShootout({ shootout: s, teams, results, today, others }: PublicShootoutProps) {
  const b = buildBracket(teams, results, s);
  const cur = currentRound(s.rounds, today);
  const curSpec = cur ? s.rounds[cur.index] : undefined;
  const rules = parseRules(s.rules);
  const past = others.filter((o) => !o.current);
  const daysLeft = curSpec?.endsOn && cur?.phase === "open" ? daysBetween(today, curSpec.endsOn) : null;
  const roundProgress = cur ? progress(b, cur.index + 1) : null;

  const recent = b.all
    .filter((m) => m.status === "decided")
    .sort((x, y) => (y.result?.decidedAt ?? "").localeCompare(x.result?.decidedAt ?? ""))
    .slice(0, 6);

  return (
    <div className="sho-page">
      <header className="sho-hero">
        <Image src="/invitational/img/today-aerial-dawn.jpg" alt="" fill priority sizes="100vw" className="sho-hero-img" />
        <div className="sho-hero-inner">
          <div className="sho-hero-top">
            <Link href="/shootout" className="sho-brand" aria-label="Pasatiempo">
              <Image src="/brand/pasatiempo-logo-1929-reverse.png" alt="" width={34} height={59} priority />
              <Image src="/invitational/img/wordmark-pasatiempo.svg" alt="Pasatiempo" className="sho-wordmark" width={168} height={43} unoptimized priority />
            </Link>
            <nav className="sho-hero-nav" aria-label="On this page">
              <a href="#bracket">Bracket</a>
              <a href="#results">Results</a>
              {rules.length > 0 && <a href="#rules">Rules</a>}
              <a href="#champions">Champions</a>
            </nav>
          </div>

          <div className="sho-hero-title">
            <p className="sho-kicker">The Men’s Club</p>
            <h1 className="sho-h1">{SEASON_LABEL[s.season]} Shootout</h1>
            <p className="sho-sub">
              {s.seasonLabel}. {s.format}
              {teams.length > 0 && `, ${teams.length} teams.`}
            </p>
          </div>

          <div className="sho-plaque">
            <div className="sho-plaque-now">
              <p className="sho-plaque-status">{statusLine(b, s.rounds, today, cur)}</p>
              {daysLeft !== null && daysLeft > 1 && (
                <p className="sho-plaque-count">
                  <span className="n">{daysLeft}</span> days left
                  {roundProgress && roundProgress.total > 0 && (
                    <>
                      {", "}
                      <span className="n">{roundProgress.decided}</span> of {roundProgress.total} matches played
                    </>
                  )}
                </p>
              )}
            </div>
            {/* The rounds in order: a real sequence, so it gets one. */}
            <ol className="sho-rail" aria-label="Rounds">
              {s.rounds.map((r, i) => {
                const p = progress(b, i + 1);
                const done = p.total > 0 && p.decided === p.total;
                const now = !b.champion && cur?.index === i && cur.phase !== "before";
                return (
                  <li key={i} className={done ? "done" : now ? "now" : ""} aria-current={now ? "step" : undefined}>
                    <span className="dot" aria-hidden />
                    <span className="nm">{r.name}</span>
                    <span className="dt">{r.endsOn ? `By ${monthDay(r.endsOn)}` : ""}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </header>

      <section id="bracket" className="sho-board-sec">
        <div className="sho-board-inner">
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
            <p className="sho-board-empty">The draw goes up here once entries close.</p>
          )}
        </div>
      </section>

      <main className="sho-main">
        <div className="sho-two">
          <section id="results" className="sho-section">
            <h2 className="sho-h2">Latest results</h2>
            {recent.length ? (
              <ol className="sho-feed">
                {recent.map((m) => (
                  <li key={m.key}>
                    <span className="score">{m.result ? (m.result.kind === "played" ? m.result.score : "W") : ""}</span>
                    <span className="what">
                      <b>{teamShort(m.winner!)}</b> beat {teamShort(m.loser!)}
                      {m.result && m.result.kind !== "played" ? ` ${resultText(m.result)}` : ""}
                      <span className="ctx">
                        {s.rounds[m.round - 1]?.name ?? `Round ${m.round}`}, {stageName(s, m)},{" "}
                        {monthDay(m.result?.playedOn ?? (m.result?.decidedAt ? clubToday(new Date(m.result.decidedAt)) : null))}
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
            <h2 className="sho-h2">The schedule</h2>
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
                    {(done || now) && <span className="p">{done ? "Complete" : `In play, ${p.decided} of ${p.total} decided`}</span>}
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
      </main>

      <section id="champions" className="sho-heritage">
        <figure className="sho-heritage-photo">
          <Image src="/invitational/img/archive-1929-opening-foursome.jpg" alt="Golfers and a gallery at Pasatiempo in 1929" fill sizes="(max-width: 900px) 100vw, 50vw" />
          <figcaption>Pasatiempo, 1929</figcaption>
        </figure>
        <div className="sho-heritage-text">
          <h2 className="sho-h2">Shootout champions</h2>
          {b.champion && (
            <p className="sho-heritage-now">
              <span>
                {SEASON_LABEL[s.season]} {s.seasonLabel}
              </span>
              {teamLong(b.champion)}
            </p>
          )}
          {past.length > 0 ? (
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
          ) : (
            !b.champion && <p className="sho-heritage-note">This season’s winners will be the first names on this list.</p>
          )}
        </div>
      </section>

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
