import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { buildBracket, currentRound, progress, teamLong } from "@/lib/shootout/bracket";
import { getResults, getTeams } from "@/lib/shootout/data";
import { clubToday, longDate } from "@/lib/shootout/format";
import { SEASON_LABEL, type Result, type Shootout, type Team } from "@/lib/shootout/types";

// The card a shared /shootout link shows in a text or an email: the course at
// dawn, the Shootout's name in the page's own serif, and where it stands
// today ("Round of 16: play by Monday, December 14"). Drawn on request, so it
// is always current.

export const OG_SIZE = { width: 1200, height: 630 };

/** The page's display serif, for the card. Falls back to the default face if it can't be fetched. */
async function caslon(): Promise<ArrayBuffer | null> {
  try {
    const css = await (await fetch("https://fonts.googleapis.com/css2?family=Libre+Caslon+Display&display=swap")).text();
    const url = css.match(/src:\s*url\((https:[^)]+)\)\s*format\('(?:truetype|opentype)'\)/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

function standing(s: Shootout, b: ReturnType<typeof buildBracket>, today: string): string {
  if (b.champion) return `Champions: ${teamLong(b.champion)}`;
  const cur = currentRound(s.rounds, today);
  if (!cur) return "The draw is set";
  const r = s.rounds[cur.index];
  if (cur.phase === "before") return `${r.name} starts ${longDate(r.startsOn)}`;
  if (cur.phase === "after" || !r.endsOn) return `${r.name}, ${progress(b, cur.index + 1).decided} of ${progress(b, cur.index + 1).total} played`;
  return `${r.name}: play by ${longDate(r.endsOn)}`;
}

export async function shootoutCard(
  s: Shootout | null,
  given?: { teams: Team[]; results: Result[]; today: string },
): Promise<ImageResponse> {
  const [photo, logo, font] = await Promise.all([
    readFile(join(process.cwd(), "public/shootout/og-base.jpg")),
    readFile(join(process.cwd(), "public/brand/pasatiempo-logo-1929-reverse.png")),
    caslon(),
  ]);
  let line = "The draw goes up once entries close";
  let teams = 0;
  if (s) {
    try {
      const [t, r] = given ? [given.teams, given.results] : await Promise.all([getTeams(s.id), getResults(s.id)]);
      teams = t.length;
      line = standing(s, buildBracket(t, r, s), given?.today ?? clubToday());
    } catch {
      line = s.format;
    }
  }
  const title = s ? `${SEASON_LABEL[s.season]} Shootout` : "Men’s Club Shootout";
  const serif = font ? "Caslon" : "serif";

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", backgroundColor: "#12301f", color: "#f2eee2" }}>
        {/* The course at dawn, already darkened into fairway green where the
            text sits (public/shootout/og-base.jpg) — a flat photo keeps the
            card small enough for every messaging app's link preview. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- rendered to an image, not a page */}
        <img src={`data:image/jpeg;base64,${photo.toString("base64")}`} width={1200} height={630} style={{ position: "absolute", top: 0, left: 0 }} alt="" />
        <div style={{ position: "absolute", left: 72, right: 72, bottom: 64, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 30, color: "#d4b177", marginBottom: 8, fontFamily: "sans-serif" }}>
            Pasatiempo Men’s Club{s ? `, ${s.seasonLabel}` : ""}
          </div>
          <div style={{ display: "flex", fontSize: 118, lineHeight: 1, letterSpacing: -2, fontFamily: serif }}>{title}</div>
          <div style={{ display: "flex", marginTop: 26, paddingTop: 22, borderTop: "2px solid rgba(212,177,119,0.45)", fontSize: 38, fontFamily: serif }}>
            {line}
          </div>
          {teams > 0 && (
            <div style={{ display: "flex", marginTop: 10, fontSize: 26, color: "rgba(242,238,226,0.72)", fontFamily: "sans-serif" }}>
              {teams} teams, two-man net best-ball match play
            </div>
          )}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- rendered to an image, not a page */}
        <img
          src={`data:image/png;base64,${logo.toString("base64")}`}
          width={66}
          height={115}
          style={{ position: "absolute", top: 48, right: 72 }}
          alt=""
        />
      </div>
    ),
    { ...OG_SIZE, fonts: font ? [{ name: "Caslon", data: font, weight: 400, style: "normal" }] : undefined },
  );
}
