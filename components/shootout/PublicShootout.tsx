import Image from "next/image";
import Link from "next/link";
import { Fragment } from "react";
import { buildBracket, currentRound, progress, teamLong, teamShort, type Bracket, type Match } from "@/lib/shootout/bracket";
import { clubToday, daysBetween, longDate, monthDay, parseRules, resultText, type RulesBlock } from "@/lib/shootout/format";
import { SEASON_LABEL, type Result, type RoundSpec, type Shootout, type Team } from "@/lib/shootout/types";
import BracketExplorer, { PrintBracket, PrintButton } from "./BracketExplorer";
import RailScroller from "./RailScroller";

// The public Shootout page (/shootout and /shootout/<slug>). Markup only:
// app/shootout/* fetches the data and passes it in — teams already stripped
// of email addresses (lib/shootout/data.ts publicTeams).
//
// Built like the club's own draw: the course at dawn, where the Shootout
// stands in one sentence and along the rounds, then the draw itself on a
// fairway-green board — names on ruled lines, joined the way a draw sheet
// joins them. Results, the rules (folded, one section at a time) and the
// champions follow; sections with nothing in them yet don't appear.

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

/** Rules text in sections: each "## " heading and what follows it. */
function ruleSections(blocks: RulesBlock[]): { title: string; blocks: RulesBlock[] }[] {
  const out: { title: string; blocks: RulesBlock[] }[] = [];
  for (const blk of blocks) {
    if (blk.kind === "h") out.push({ title: blk.text, blocks: [] });
    else {
      if (!out.length) out.push({ title: "Format", blocks: [] });
      out[out.length - 1].blocks.push(blk);
    }
  }
  return out;
}

/** The contact line with any phone number made tappable. */
function ContactText({ text }: { text: string }) {
  const parts = text.split(/(\(?\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4})/);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <a key={i} href={`tel:${p.replace(/\D/g, "")}`} className="sho-tel">
            {p}
          </a>
        ) : (
          // Punctuation leading into a number reads oddly next to the button.
          <Fragment key={i}>{i + 1 < parts.length ? p.replace(/[\s,:—–-]+$/, " ") : p}</Fragment>
        ),
      )}
    </>
  );
}

export default function PublicShootout({ shootout: s, teams, results, today, others }: PublicShootoutProps) {
  const b = buildBracket(teams, results, s);
  const cur = currentRound(s.rounds, today);
  const curSpec = cur ? s.rounds[cur.index] : undefined;
  const sections = ruleSections(parseRules(s.rules));
  const past = others.filter((o) => !o.current);
  const daysLeft = curSpec?.endsOn && cur?.phase === "open" ? daysBetween(today, curSpec.endsOn) : null;
  const roundProgress = cur ? progress(b, cur.index + 1) : null;
  const hasChampions = past.length > 0 || !!b.champion;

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
              <a href="#bracket">The draw</a>
              {recent.length > 0 && <a href="#results">Results</a>}
              {sections.length > 0 && <a href="#rules">Rules</a>}
            </nav>
          </div>

          <div className="sho-hero-title">
            <h1 className="sho-h1">{SEASON_LABEL[s.season]} Shootout</h1>
            <p className="sho-sub">
              Pasatiempo Men’s Club, {s.seasonLabel}. {s.format}.
            </p>
          </div>

          <div className="sho-plaque">
            {b.champion ? (
              // The moment the final is recorded, the top of the page belongs to the winners.
              <div className="sho-champion">
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
                  <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
                  <path d="M17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3" />
                </svg>
                <div>
                  <p className="lbl">
                    {SEASON_LABEL[s.season]} Shootout champions, {s.seasonLabel}
                  </p>
                  <p className="who">{teamLong(b.champion)}</p>
                  {b.championship.length > 0 && b.championship[b.championship.length - 1][0].result && (
                    <p className="how">
                      Won the Championship {resultText(b.championship[b.championship.length - 1][0].result!)}
                      {b.championship[b.championship.length - 1][0].loser ? ` against ${teamShort(b.championship[b.championship.length - 1][0].loser!)}` : ""}.
                    </p>
                  )}
                </div>
              </div>
            ) : (
            <div>
              <p className="sho-plaque-status">{statusLine(b, s.rounds, today, cur)}</p>
              {daysLeft !== null && daysLeft > 1 && (
                <p className="sho-plaque-count">
                  {daysLeft} days to go
                  {roundProgress && roundProgress.total > 0 && `, ${roundProgress.decided} of ${roundProgress.total} matches played`}
                </p>
              )}
            </div>
            )}
            {/* The rounds in order, with their windows: the schedule. */}
            <div className="sho-sched">
            <p className="sho-sched-lbl" id="sho-sched-lbl">Schedule</p>
            <ol className="sho-rail" aria-labelledby="sho-sched-lbl">
              {s.rounds.map((r, i) => {
                const p = progress(b, i + 1);
                const done = p.total > 0 && p.decided === p.total;
                const now = !b.champion && cur?.index === i && cur.phase !== "before";
                return (
                  <li key={i} className={done ? "done" : now ? "now" : ""} aria-current={now ? "step" : undefined}>
                    <button type="button" className="sho-rail-btn" aria-label={`${r.name}: show in the draw`}>
                      <span className="dot" aria-hidden />
                      <span className="nm">{r.name}</span>
                      <span className="dt">
                        {r.startsOn && r.endsOn ? `${monthDay(r.startsOn)} – ${monthDay(r.endsOn)}` : r.endsOn ? `By ${monthDay(r.endsOn)}` : "Dates to come"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            </div>
            <RailScroller />
          </div>
        </div>
      </header>

      <section id="bracket" className="sho-board-sec" aria-label="The draw">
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
        {recent.length > 0 && (
          <section id="results" className="sho-section">
            <h2 className="sho-h2">Latest results</h2>
            <ol className="sho-feed">
              {recent.map((m) => (
                <li key={m.key}>
                  <span className="when">
                    {monthDay(m.result?.playedOn ?? (m.result?.decidedAt ? clubToday(new Date(m.result.decidedAt)) : null))}
                  </span>
                  <span className="what">
                    <b>{teamShort(m.winner!)}</b> beat {teamShort(m.loser!)}{" "}
                    <span className="score">{m.result ? resultText(m.result) : ""}</span>
                    <span className="ctx">
                      {s.rounds[m.round - 1]?.name ?? `Round ${m.round}`}, {stageName(s, m)}
                      {m.result?.note ? `. ${m.result.note}` : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {sections.length > 0 && (
          <section id="rules" className="sho-section">
            <h2 className="sho-h2">How it works</h2>
            <div className="sho-rules">
              {sections.map((sec, i) => (
                <details key={sec.title} className="sho-rule" open={i === 0}>
                  <summary>
                    <span>{sec.title}</span>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </summary>
                  <div className="sho-rule-body">
                    {sec.blocks.map((blk, k) =>
                      blk.kind === "ul" ? (
                        <ul key={k}>
                          {blk.items.map((it, j) => (
                            <li key={j}>{it}</li>
                          ))}
                        </ul>
                      ) : blk.kind === "p" ? (
                        <p key={k}>{blk.text}</p>
                      ) : null,
                    )}
                  </div>
                </details>
              ))}
            </div>
          </section>
        )}

        {hasChampions && (
          <section id="champions" className="sho-section">
            <h2 className="sho-h2">Champions</h2>
            <ul className="sho-champs">
              {b.champion && (
                <li className="now">
                  <span className="s">
                    {SEASON_LABEL[s.season]} {s.seasonLabel}
                  </span>
                  <span className="w">{teamLong(b.champion)}</span>
                </li>
              )}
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
        <Image src="/invitational/img/archive-1929-opening-foursome.jpg" alt="" fill sizes="100vw" className="sho-foot-img" />
        <div className="sho-foot-inner">
          <div className="sho-foot-contact">
            <h2>Questions, or ready to play?</h2>
            <p>Let the Pro Shop know when your match is set, so your scorecards are waiting for you.</p>
            {s.contact && (
              <p className="line">
                <ContactText text={s.contact} />
              </p>
            )}
          </div>
          <div className="sho-foot-club">
            <Image src="/brand/pasatiempo-logo-1929-reverse.png" alt="Pasatiempo Golf Club, 1929" width={40} height={70} />
            <p>
              Pasatiempo Golf Club
              <br />
              Santa Cruz, California
            </p>
          </div>
        </div>
        <p className="sho-foot-caption">Photograph: Pasatiempo, 1929</p>
      </footer>
    </div>
  );
}
