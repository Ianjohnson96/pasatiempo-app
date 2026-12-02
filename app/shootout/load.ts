import type { Metadata } from "next";
import type { PublicShootoutProps } from "@/components/shootout/PublicShootout";
import { getResults, getTeams, listPublished, publicTeams, summaries } from "@/lib/shootout/data";
import { clubToday } from "@/lib/shootout/format";
import { SEASON_LABEL, type Shootout } from "@/lib/shootout/types";

// What the public page needs for one Shootout. Email addresses are dropped
// here, on the server, before anything reaches the page.
export async function publicProps(s: Shootout, currentId: string | null): Promise<PublicShootoutProps> {
  const [teams, results, published] = await Promise.all([getTeams(s.id), getResults(s.id), listPublished()]);
  const others = (await summaries(published.filter((o) => o.id !== s.id))).map((o) => ({
    slug: o.shootout.slug,
    name: o.shootout.name,
    season: o.shootout.season,
    seasonLabel: o.shootout.seasonLabel,
    champion: o.champion,
    current: o.shootout.id === currentId,
  }));
  return { shootout: s, teams: publicTeams(teams), results, today: clubToday(), others };
}

export function shootoutMetadata(s: Shootout | null): Metadata {
  if (!s) return { title: "Men's Club Shootout · Pasatiempo" };
  const title = `${SEASON_LABEL[s.season]} Shootout ${s.seasonLabel} · Pasatiempo Men's Club`;
  const description = `${s.name} ${s.seasonLabel} — ${s.format}. The bracket, latest results, schedule and rules.`;
  return {
    title,
    description,
    openGraph: { type: "website", title, description, images: [{ url: "/invitational/img/event/event-handshake-green.jpg" }] },
  };
}
