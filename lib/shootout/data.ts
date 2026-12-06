import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildBracket } from "./bracket";
import type { Result, ResultKind, RoundSpec, Season, Shootout, Team } from "./types";

// Reads for the Shootouts (schema `shootout`, supabase/migration-shootout.sql).
// Server only: the service_role key bypasses RLS, and teams carry players'
// email addresses — the public page gets them through publicTeams(), which
// drops the addresses before anything is rendered.

import { notifyFrom, type ShootoutNotify } from "./email";

export const db = () => createAdminClient("shootout");

interface ShootoutRow {
  id: string;
  slug: string;
  name: string;
  season: Season;
  season_label: string;
  format: string;
  flight_names: string[];
  flight_size: number;
  rounds: RoundSpec[] | null;
  rules: string;
  contact: string;
  published: boolean;
  featured: boolean;
  updated_at: string | null;
}

interface TeamRow {
  id: string;
  flight: number;
  seed: number;
  p1_first: string;
  p1_last: string;
  p1_email: string | null;
  p2_first: string;
  p2_last: string;
  p2_email: string | null;
}

interface ResultRow {
  match_key: string;
  winner_id: string;
  kind: ResultKind;
  score: string | null;
  played_on: string | null;
  note: string | null;
  decided_at: string | null;
}

const SHOOTOUT_COLS = "id, slug, name, season, season_label, format, flight_names, flight_size, rounds, rules, contact, published, featured, updated_at";

function toShootout(r: ShootoutRow): Shootout {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    season: r.season,
    seasonLabel: r.season_label,
    format: r.format,
    flightNames: r.flight_names,
    flightSize: r.flight_size,
    rounds: Array.isArray(r.rounds) ? r.rounds : [],
    rules: r.rules,
    contact: r.contact,
    published: r.published,
    featured: r.featured,
    updatedAt: r.updated_at,
  };
}

function toTeam(r: TeamRow): Team {
  return {
    id: r.id,
    flight: r.flight,
    seed: r.seed,
    players: [
      { first: r.p1_first, last: r.p1_last, email: r.p1_email },
      { first: r.p2_first, last: r.p2_last, email: r.p2_email },
    ],
  };
}

function toResult(r: ResultRow): Result {
  return {
    matchKey: r.match_key,
    winnerId: r.winner_id,
    kind: r.kind,
    score: r.score,
    playedOn: r.played_on,
    note: r.note,
    decidedAt: r.decided_at,
  };
}

/** Every Shootout, newest first. */
export async function listShootouts(): Promise<Shootout[]> {
  const { data, error } = await db().from("shootouts").select(SHOOTOUT_COLS).order("created_at", { ascending: false });
  if (error) throw error;
  return (data as ShootoutRow[]).map(toShootout);
}

export async function getShootout(id: string): Promise<Shootout | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await db().from("shootouts").select(SHOOTOUT_COLS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? toShootout(data as ShootoutRow) : null;
}

/**
 * A Shootout's email settings (Shootout → Emails). Read on its own so the
 * rest of the app keeps working before migration-shootout-2.sql is run: the
 * defaults apply until then.
 */
export async function getNotify(id: string): Promise<ShootoutNotify> {
  const { data, error } = await db().from("shootouts").select("notify").eq("id", id).maybeSingle();
  if (error || !data) return notifyFrom(null);
  return notifyFrom((data as { notify: unknown }).notify);
}

/** A published Shootout by its public address. Once per render (metadata and page share it). */
export const getPublishedBySlug = cache(async function getPublishedBySlug(slug: string): Promise<Shootout | null> {
  const { data, error } = await db().from("shootouts").select(SHOOTOUT_COLS).eq("slug", slug).eq("published", true).maybeSingle();
  if (error) throw error;
  return data ? toShootout(data as ShootoutRow) : null;
});

/** What /shootout shows: the featured one, else the newest published. Once per render. */
export const getCurrentPublished = cache(async function getCurrentPublished(): Promise<Shootout | null> {
  const { data, error } = await db()
    .from("shootouts")
    .select(SHOOTOUT_COLS)
    .eq("published", true)
    .order("featured", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  return data?.[0] ? toShootout(data[0] as ShootoutRow) : null;
});

export async function getTeams(shootoutId: string): Promise<Team[]> {
  const { data, error } = await db()
    .from("teams")
    .select("id, flight, seed, p1_first, p1_last, p1_email, p2_first, p2_last, p2_email")
    .eq("shootout_id", shootoutId)
    .order("flight")
    .order("seed");
  if (error) throw error;
  return (data as TeamRow[]).map(toTeam);
}

export async function getResults(shootoutId: string): Promise<Result[]> {
  const { data, error } = await db().from("results").select("match_key, winner_id, kind, score, played_on, note, decided_at").eq("shootout_id", shootoutId);
  if (error) throw error;
  return (data as ResultRow[]).map(toResult);
}

/** Teams without their email addresses — for anything a visitor can see. */
export function publicTeams(teams: Team[]): Team[] {
  return teams.map((t) => ({
    ...t,
    players: t.players.map((p) => ({ first: p.first, last: p.last })) as Team["players"],
  }));
}

export interface ShootoutSummary {
  shootout: Shootout;
  teams: number;
  decided: number;
  total: number;
  champion: Team | null;
}

/** Each Shootout with its progress and champion — the archive and the staff index. */
export async function summaries(list: Shootout[]): Promise<ShootoutSummary[]> {
  return Promise.all(
    list.map(async (s) => {
      const [teams, results] = await Promise.all([getTeams(s.id), getResults(s.id)]);
      const b = buildBracket(teams, results, s);
      const real = b.all.filter((m) => m.status !== "bye" && m.status !== "empty");
      return {
        shootout: s,
        teams: teams.length,
        decided: real.filter((m) => m.status === "decided").length,
        total: real.length,
        champion: b.champion ? publicTeams([b.champion])[0] : null,
      };
    }),
  );
}

/** Every published Shootout, for the public archive. */
export async function listPublished(): Promise<Shootout[]> {
  return (await listShootouts()).filter((s) => s.published);
}
