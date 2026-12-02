import Image from "next/image";
import Link from "next/link";
import { buildBracket, currentRound, progress, teamLong, teamShort, type Match } from "@/lib/shootout/bracket";
import { clubToday, daysBetween, monthDay, parseRules, resultText, shortDate, windowLabel } from "@/lib/shootout/format";
import { SEASON_LABEL, type Result, type Shootout, type Team } from "@/lib/shootout/types";
import BracketExplorer from "./BracketExplorer";

// The public Shootout page (/shootout and /shootout/<slug>). Markup only:
// app/shootout/* fetches the data and passes it in — teams already stripped
// of email addresses (lib/shootout/data.ts publicTeams).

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

export default function PublicShootout({ shootout: s, teams, results, today, others }: PublicShootoutProps) {
  const b = buildBracket(teams, results, s);
  const cur = currentRound(s.rounds, today);
  const curSpec = cur ? s.rounds[cur.index] : undefined;
  const all = progress(b);
  const pct = all.total ? Math.round((all.decided / all.total) * 100) : 0;
  const players = teams.length * 2;
  const seasonWord = SEASON_LABEL[s.season];
  const rules = parseRules(s.rules);

  const recent = b.all
    .filter((m) => m.status === "decided")
    .sort((x, y) => (y.result?.decidedAt ?? "").localeCompare(x.result?.decidedAt ?? ""))
    .slice(0, 8);

  // The scoreboard strip.
  let nowV = "—";
  let nowN = "";
  let winV = "—";
  let winN = "";
  if (b.champion) {
    nowV = "Complete";
    nowN = `${teamShort(b.champion)} are the champions`;
  } else if (cur && curSpec) {
    nowV = cur.phase === "before" ? "Starting soon" : curSpec.name;
    nowN = cur.phase === "before" ? `${curSpec.name} opens ${shortDate(curSpec.startsOn)}` : cur.phase === "after" ? "Final deadline passed" : `Round ${cur.index + 1} of ${s.rounds.length}`;
    winV = windowLabel(curSpec.startsOn, curSpec.endsOn);
    if (curSpec.endsOn) {
      const left = daysBetween(today, curSpec.endsOn);
      winN = left > 1 ? `Deadline in ${left} days` : left === 1 ? "Deadline tomorrow" : left === 0 ? "Deadline today" : `Deadline was ${monthDay(curSpec.endsOn)}`;
    }
  }

  const past = others.filter((o) => !o.current);

  return (
    <div className="sho-page">
      <header className="sho-top">
        <div className="sho-top-inner">
          <Link href="/shootout" className="sho-top-brand">
            <Image src="/brand/pasatiempo-logo-1929-reverse.png" alt="" width={28} height={49} />
            <span>Men&apos;s Club Shootout</span>
          </Link>
          <nav className="sho-top-nav" aria-label="On this page">
            <a href="#bracket">Bracket</a>
            <a href="#results">Results</a>
            <a href="#schedule">Schedule</a>
            {rules.length > 0 && <a href="#rules">Rules</a>}
            {past.length > 0 && <a href="#champions">Champions</a>}
          </nav>
        </div>
      </header>

      <section className="sho-hero">
        <Image
          src="/invitational/img/event/event-handshake-green.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="sho-hero-img"
        />
        <div className="sho-hero-inner">
          <Image className="sho-hero-logo" src="/brand/pasatiempo-logo-1929-reverse.png" alt="Pasatiempo Golf Club, 1929" width={92} height={160} priority />
          <div>
            <p className="sho-eyebrow">Pasatiempo Men&apos;s Club · {s.seasonLabel}</p>
            <h1 className="sho-title">
              {/(summer|winter)\s+shootout/i.test(s.name) ? (
                <>
                  {seasonWord} <em>Shootout</em>
                </>
              ) : (
                s.name
              )}
            </h1>
            <p className="sho-sub">
              <b>{s.format}</b>
              {teams.length > 0 && (
                <>
                  {" "}
                  · {teams.length} teams in {s.flightNames.length === 1 ? "one flight" : `${s.flightNames.length} flights`}
                </>
              )}
            </p>
          </div>
          {b.champion && (
            <div className="sho-champ-banner">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#c49c6c" strokeWidth="1.8" aria-hidden>
                <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
                <path d="M17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3" />
              </svg>
              <div>
                <div className="lbl">
                  {seasonWord} {s.seasonLabel} Champions
                </div>
                <div className="who">{teamLong(b.champion)}</div>
              </div>
            </div>
          )}
        </div>
        <div className="sho-strip">
          <div className="sho-stat">
            <div className="k">Now playing</div>
            <div className="v">{nowV}</div>
            <div className="n">{nowN}</div>
          </div>
          <div className="sho-stat">
            <div className="k">Play window</div>
            <div className="v">{winV}</div>
            <div className="n">{winN}</div>
          </div>
          <div className="sho-stat">
            <div className="k">Matches played</div>
            <div className="v">
              {all.decided}
              <span style={{ opacity: 0.55 }}> / {all.total}</span>
            </div>
            <div className="sho-meter" aria-hidden>
              <i style={{ width: `${pct}%` }} />
            </div>
          </div>
          <div className="sho-stat">
            <div className="k">The field</div>
            <div className="v">{teams.length} teams</div>
            <div className="n">
              {players} players · {s.flightNames.length} {s.flightNames.length === 1 ? "flight" : "flights"}
            </div>
          </div>
        </div>
      </section>

      <main className="sho-main">
        <section id="bracket" style={{ scrollMarginTop: 70 }}>
          {teams.length ? (
            <BracketExplorer
              shootout={{ flightNames: s.flightNames, flightSize: s.flightSize, rounds: s.rounds }}
              teams={teams}
              results={results}
              today={today}
              storageKey={`shootout:${s.slug}:team`}
            />
          ) : (
            <div className="sho-empty" style={{ marginTop: 28 }}>
              The draw hasn&apos;t been posted yet. Check back once entries close.
            </div>
          )}
        </section>

        <div className="sho-two">
          <section id="results" className="sho-section">
            <h2 className="sho-h2">Latest results</h2>
            {recent.length ? (
              <ul className="sho-feed">
                {recent.map((m) => (
                  <li key={m.key}>
                    <div className="when">{monthDay(m.result?.playedOn ?? (m.result?.decidedAt ? clubToday(new Date(m.result.decidedAt)) : null)) || "—"}</div>
                    <div>
                      <div className="ctx">
                        {s.rounds[m.round - 1]?.name ?? `Round ${m.round}`} · {stageName(s, m)}
                      </div>
                      <div className="what">
                        <b>{teamShort(m.winner!)}</b> def. {teamShort(m.loser!)}{" "}
                        <span className="score">{m.result ? resultText(m.result) : ""}</span>
                      </div>
                      {m.result?.note && <div style={{ fontSize: 13, color: "var(--ink-soft)", marginTop: 2 }}>{m.result.note}</div>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="sho-empty">
                No results yet.{" "}
                {s.rounds[0]?.endsOn ? `First-round matches are to be played by ${shortDate(s.rounds[0].endsOn)}.` : ""}
              </div>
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
                  <li key={i} className={done ? "done" : now ? "now" : ""}>
                    <div className="r">
                      {r.name}
                      {now && <span className="sho-pill now">In play</span>}
                      {done && <span className="sho-pill done">Complete</span>}
                    </div>
                    <div className="d">
                      {r.startsOn && r.endsOn ? `${shortDate(r.startsOn)} – ${shortDate(r.endsOn)}` : windowLabel(r.startsOn, r.endsOn)}
                      {p.total > 0 && !done ? ` · ${p.decided} of ${p.total} played` : ""}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>

        {rules.length > 0 && (
          <section id="rules" className="sho-section">
            <h2 className="sho-h2">
              Format &amp; rules <small>{s.format}</small>
            </h2>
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
            <div className="sho-champs">
              {past.map((o) => (
                <Link key={o.slug} href={`/shootout/${o.slug}`} className="sho-champ">
                  <div className="s">
                    {SEASON_LABEL[o.season]} Shootout · {o.seasonLabel}
                  </div>
                  <div className={`w${o.champion ? "" : " tbd"}`}>{o.champion ? teamLong(o.champion) : "In progress"}</div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="sho-foot">
        <div className="sho-foot-inner">
          <Image src="/brand/pasatiempo-logo-1929-reverse.png" alt="" width={40} height={70} />
          <div>
            <div className="club">Pasatiempo Golf Club</div>
            <div>Men&apos;s Club · Santa Cruz, California</div>
          </div>
          {s.contact && <div className="contact">{s.contact}</div>}
        </div>
      </footer>
    </div>
  );
}
