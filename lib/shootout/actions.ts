"use server";

import { revalidatePath } from "next/cache";
import { assertApp } from "@/lib/hub/access";
import { logActivity } from "@/lib/hub/log";
import { createHubClient } from "@/lib/supabase/admin";
import { buildBracket, fitRounds, teamShort } from "./bracket";
import { mailConfigured, sendMail, type Mail } from "../mail";
import { db, getNotify, getResults, getShootout, getTeams, listShootouts } from "./data";
import { cleanNotify, matchMails, resultMails, sampleShootoutEmail, SHOOTOUT_EMAILS, type ShootoutEmailKind } from "./email";
import { clubToday, EMAIL_RE, normalizeScore, slugify } from "./format";
import { FLIGHT_COUNTS, FLIGHT_SIZES, RESULT_KINDS, SEASON_LABEL, type Player, type ResultKind, type RoundSpec, type Season, type Shootout } from "./types";

// Every change the shop makes to a Shootout goes through here. Recording a
// result is open to anyone with Shootout access; setting a Shootout up
// (teams, format, dates, rules, publishing) is for Shootout admins.
//
// After any change, results that no longer fit the bracket — because an
// earlier result or the draw changed underneath them — are removed, so the
// stored results always match what the bracket shows.

export type ActionResult<T = void> = { ok: true; value: T } | { ok: false; error: string };

function fail(e: unknown, fallback: string): { ok: false; error: string } {
  if (e instanceof Error && e.message && !/fetch failed|JWT|PGRST/i.test(e.message)) return { ok: false, error: e.message };
  return { ok: false, error: fallback };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function refresh(s: Pick<Shootout, "id" | "slug">) {
  revalidatePath("/admin");
  revalidatePath("/admin/shootout");
  revalidatePath(`/admin/shootout/${s.id}`, "layout");
  revalidatePath("/shootout");
  revalidatePath(`/shootout/${s.slug}`);
}

/** Drop stored results the bracket no longer uses. Returns how many went. */
async function sweep(s: Shootout): Promise<number> {
  const [teams, results] = await Promise.all([getTeams(s.id), getResults(s.id)]);
  const { stale } = buildBracket(teams, results, s);
  if (!stale.length) return 0;
  const { error } = await db().from("results").delete().eq("shootout_id", s.id).in("match_key", stale);
  if (error) throw error;
  return stale.length;
}

async function load(id: string): Promise<Shootout> {
  const s = await getShootout(id);
  if (!s) throw new Error("That Shootout no longer exists.");
  return s;
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

export interface ResultInput {
  shootoutId: string;
  matchKey: string;
  winnerId: string;
  kind: ResultKind;
  score: string;
  playedOn: string;
  note: string;
}

// ---------------------------------------------------------------------------
// Emails to the players (Shootout → Emails sets which go and their words)
// ---------------------------------------------------------------------------

/** The public bracket the emails link to. */
function bracketUrl(s: Pick<Shootout, "slug" | "featured">): string {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://app.pasatiempo.com").replace(/\/$/, "");
  return s.featured ? `${site}/shootout` : `${site}/shootout/${s.slug}`;
}

/** Send a batch; returns how many went and the first error, if any. Never throws. */
async function sendAll(mails: Mail[]): Promise<{ sent: number; error: string | null }> {
  let sent = 0;
  let error: string | null = null;
  for (const m of mails) {
    try {
      const err = await sendMail(m);
      if (err) error ??= err;
      else sent++;
    } catch (e) {
      error ??= e instanceof Error ? e.message : String(e);
    }
  }
  return { sent, error };
}

/**
 * After a new result: "You won", "You lost" and "Next match set", as the
 * Shootout's email settings say. Best effort: a failed email never undoes or
 * fails the result; it's logged instead.
 */
/** Did this match's result emails already go out (it was cleared and is being recorded again)? */
async function resultAlreadyEmailed(shootoutId: string, matchKey: string): Promise<boolean> {
  const { data, error } = await createHubClient()
    .from("activity")
    .select("detail")
    .eq("app", "shootout")
    .eq("action", "email.result")
    .contains("detail", { shootout: shootoutId, match: matchKey })
    .limit(20);
  if (error) return false; // can't tell: send, as a first result would
  return (data ?? []).some((r) => Number((r.detail as { sent?: unknown } | null)?.sent) > 0);
}

async function emailResult(s: Shootout, matchKey: string, actor: string): Promise<number> {
  try {
    if (!mailConfigured()) return 0;
    const [teams, results, notify] = await Promise.all([getTeams(s.id), getResults(s.id), getNotify(s.id)]);
    const { mails, kinds } = resultMails(s, teams, results, matchKey, bracketUrl(s), notify);
    if (!mails.length) return 0;
    const { sent, error } = await sendAll(mails);
    if (error) console.error(`Shootout result email (${s.name}, ${matchKey}): ${error}`);
    await logActivity({
      actor,
      app: "shootout",
      action: "email.result",
      target: s.name,
      detail: { shootout: s.id, match: matchKey, kinds, sent, failed: mails.length - sent },
    });
    return sent;
  } catch (e) {
    console.error("Shootout result email crashed:", e);
    return 0;
  }
}

/** Save the Shootout's email settings and wording (admins). */
export async function saveNotify(id: string, raw: unknown): Promise<ActionResult> {
  try {
    const me = await assertApp("shootout", ["admin"]);
    const s = await load(id);
    const c = cleanNotify(raw);
    if (!c.ok) throw new Error(c.error);
    const { error } = await db().from("shootouts").update({ notify: c.value, updated_by: me.email }).eq("id", s.id);
    if (error) {
      if (/notify/i.test(error.message))
        throw new Error("The database needs one update first: run supabase/migration-shootout-2.sql in the Supabase SQL Editor.");
      throw error;
    }
    await logActivity({ actor: me.email, app: "shootout", action: "email.settings", target: s.name, detail: { changed: Object.keys(c.value.words) } });
    revalidatePath(`/admin/shootout/${s.id}/emails`);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't save the email settings.");
  }
}

/** One email, as the editor has it now (unsaved words included), with a made-up match, to the admin. */
export async function sendShootoutTest(id: string, kind: ShootoutEmailKind, raw: unknown): Promise<ActionResult<{ to: string }>> {
  try {
    const me = await assertApp("shootout", ["admin"]);
    const s = await load(id);
    if (!SHOOTOUT_EMAILS.includes(kind)) throw new Error("Pick an email.");
    if (!mailConfigured()) throw new Error("Email isn't set up on this site yet.");
    const c = cleanNotify(raw);
    if (!c.ok) throw new Error(c.error);
    const msg = sampleShootoutEmail(kind, c.value, bracketUrl(s));
    const err = await sendMail({ to: me.email, ...msg, subject: `Test: ${msg.subject}` });
    if (err) throw new Error(`The test didn't go: ${err}`);
    return { ok: true, value: { to: me.email } };
  } catch (e) {
    return fail(e, "Couldn't send the test.");
  }
}

/** "Your match" to every team with a match still to play in the current round (admins). */
export async function sendMatchEmails(id: string): Promise<ActionResult<{ sent: number; matches: number }>> {
  try {
    const me = await assertApp("shootout", ["admin"]);
    const s = await load(id);
    if (!mailConfigured()) throw new Error("Email isn't set up on this site yet.");
    const [teams, results, notify] = await Promise.all([getTeams(s.id), getResults(s.id), getNotify(s.id)]);
    const { mails, matches } = matchMails(s, teams, results, bracketUrl(s), notify, clubToday());
    if (!matches) throw new Error("No matches are waiting to be played right now.");
    const { sent, error } = await sendAll(mails);
    await logActivity({ actor: me.email, app: "shootout", action: "email.matches", target: s.name, detail: { matches, sent, failed: mails.length - sent } });
    if (!sent && error) throw new Error(`The emails didn't go: ${error}`);
    return { ok: true, value: { sent, matches } };
  } catch (e) {
    return fail(e, "Couldn't send the match emails.");
  }
}

/** Record (or correct) who won a match. Returns how many later results had to be cleared, and how many emails went. */
export async function recordResult(input: ResultInput): Promise<ActionResult<{ cleared: number; emailed: number }>> {
  try {
    const me = await assertApp("shootout");
    const s = await load(input.shootoutId);
    const [teams, results] = await Promise.all([getTeams(s.id), getResults(s.id)]);
    const match = buildBracket(teams, results, s).byKey.get(input.matchKey);
    if (!match) throw new Error("That match isn't in this bracket.");
    if (match.status !== "ready" && match.status !== "decided") throw new Error("Both teams need to be known before a result can be recorded.");
    const ids = [match.top.team!.id, match.bottom.team!.id];
    if (!ids.includes(input.winnerId)) throw new Error("Pick the winning team.");
    if (!RESULT_KINDS.includes(input.kind)) throw new Error("Pick how the match was decided.");
    const score = input.kind === "played" ? normalizeScore(input.score) : "";
    if (input.kind === "played" && !score) throw new Error("Enter the score, e.g. 3&2 or 1 up.");
    if (score.length > 40) throw new Error("That score is too long.");
    if (input.playedOn && !DATE_RE.test(input.playedOn)) throw new Error("The date played isn't a date.");
    const note = input.note.trim().slice(0, 400);

    const { error } = await db()
      .from("results")
      .upsert(
        {
          shootout_id: s.id,
          match_key: match.key,
          winner_id: input.winnerId,
          kind: input.kind,
          score: score || null,
          played_on: input.playedOn || null,
          note: note || null,
          decided_at: new Date().toISOString(),
          decided_by: me.email,
        },
        { onConflict: "shootout_id,match_key" },
      );
    if (error) throw error;
    const cleared = await sweep(s);

    const winner = teams.find((t) => t.id === input.winnerId)!;
    const loser = teams.find((t) => t.id === ids.find((i) => i !== input.winnerId))!;
    await logActivity({
      actor: me.email,
      app: "shootout",
      action: match.result ? "result.correct" : "result.record",
      target: s.name + (s.seasonLabel ? ` ${s.seasonLabel}` : ""),
      detail: { match: match.key, winner: teamShort(winner), loser: teamShort(loser), kind: input.kind, score, cleared },
    });
    refresh(s);
    // A first result emails the players; a correction doesn't send again,
    // and neither does recording a match again after clearing it.
    const emailed = match.result || (await resultAlreadyEmailed(s.id, match.key)) ? 0 : await emailResult(s, match.key, me.email);
    return { ok: true, value: { cleared, emailed } };
  } catch (e) {
    return fail(e, "Couldn't save the result.");
  }
}

/** Undo a result. Any later results that depended on it go too. */
export async function clearResult(shootoutId: string, matchKey: string): Promise<ActionResult<{ cleared: number }>> {
  try {
    const me = await assertApp("shootout");
    const s = await load(shootoutId);
    const { error } = await db().from("results").delete().eq("shootout_id", s.id).eq("match_key", matchKey);
    if (error) throw error;
    const cleared = await sweep(s);
    await logActivity({ actor: me.email, app: "shootout", action: "result.clear", target: s.name, detail: { match: matchKey, cleared } });
    refresh(s);
    return { ok: true, value: { cleared } };
  } catch (e) {
    return fail(e, "Couldn't clear the result.");
  }
}

// ---------------------------------------------------------------------------
// Setting a Shootout up (admins)
// ---------------------------------------------------------------------------

export interface NewShootoutInput {
  season: Season;
  seasonLabel: string;
  /** Copy format, flight names, rules and contact from this one. */
  copyFrom: string | null;
}

export async function createShootout(input: NewShootoutInput): Promise<ActionResult<{ id: string }>> {
  try {
    const me = await assertApp("shootout", ["admin"]);
    if (input.season !== "summer" && input.season !== "winter") throw new Error("Pick Summer or Winter.");
    const label = input.seasonLabel.trim().slice(0, 20);
    if (!label) throw new Error("Enter the season, e.g. 2027 or 2027–28.");
    const all = await listShootouts();
    const base = (input.copyFrom && all.find((s) => s.id === input.copyFrom)) || all.find((s) => s.season === input.season) || all[0];
    const name = `Men's Club ${SEASON_LABEL[input.season]} Shootout`;
    let slug = slugify(`${input.season} ${label}`);
    if (all.some((s) => s.slug === slug)) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    const flightNames = base?.flightNames ?? ["Flight 1", "Flight 2"];
    const flightSize = base?.flightSize ?? 16;
    const { data, error } = await db()
      .from("shootouts")
      .insert({
        slug,
        name,
        season: input.season,
        season_label: label,
        format: base?.format ?? "Two-Man Net Best-Ball Match Play",
        flight_names: flightNames,
        flight_size: flightSize,
        // Names carried over, dates left for the new season.
        rounds: fitRounds(
          (base?.rounds ?? []).map((r) => ({ name: r.name, startsOn: null, endsOn: null })),
          flightNames.length,
          flightSize,
        ),
        rules: base?.rules ?? "",
        contact: base?.contact ?? "",
        updated_by: me.email,
      })
      .select("id")
      .single();
    if (error) throw error;
    await logActivity({ actor: me.email, app: "shootout", action: "shootout.create", target: `${name} ${label}` });
    refresh({ id: data.id, slug });
    return { ok: true, value: { id: data.id } };
  } catch (e) {
    return fail(e, "Couldn't create the Shootout.");
  }
}

export interface SettingsInput {
  name: string;
  season: Season;
  seasonLabel: string;
  slug: string;
  format: string;
  flightNames: string[];
  flightSize: number;
  rounds: RoundSpec[];
  rules: string;
  contact: string;
  published: boolean;
  featured: boolean;
}

export async function saveSettings(id: string, input: SettingsInput): Promise<ActionResult<{ cleared: number }>> {
  try {
    const me = await assertApp("shootout", ["admin"]);
    const s = await load(id);
    const name = input.name.trim();
    if (!name) throw new Error("Give the Shootout a name.");
    if (input.season !== "summer" && input.season !== "winter") throw new Error("Pick Summer or Winter.");
    const slug = slugify(input.slug || `${input.season} ${input.seasonLabel}`);
    if (!slug) throw new Error("Give the page an address.");
    const flightNames = input.flightNames.map((n, i) => n.trim() || `Flight ${i + 1}`);
    if (!(FLIGHT_COUNTS as readonly number[]).includes(flightNames.length)) throw new Error("A Shootout has 1, 2 or 4 flights.");
    if (!(FLIGHT_SIZES as readonly number[]).includes(input.flightSize)) throw new Error("Each flight's draw is 4, 8, 16 or 32 places.");
    const rounds = fitRounds(input.rounds, flightNames.length, input.flightSize).map((r, i) => {
      const startsOn = r.startsOn && DATE_RE.test(r.startsOn) ? r.startsOn : null;
      const endsOn = r.endsOn && DATE_RE.test(r.endsOn) ? r.endsOn : null;
      if (startsOn && endsOn && endsOn < startsOn) throw new Error(`${r.name || `Round ${i + 1}`} ends before it starts.`);
      return { name: r.name.trim() || `Round ${i + 1}`, startsOn, endsOn };
    });

    // A smaller format can't silently drop teams already in the draw.
    const teams = await getTeams(s.id);
    const outside = teams.filter((t) => t.flight > flightNames.length || t.seed > input.flightSize);
    if (outside.length)
      throw new Error(
        `${outside.length} team${outside.length === 1 ? " is" : "s are"} outside that format (e.g. ${teamShort(outside[0])}). Move or remove them on the Teams page first.`,
      );

    const others = await listShootouts();
    if (others.some((o) => o.id !== s.id && o.slug === slug)) throw new Error("Another Shootout already uses that page address.");

    if (input.featured) {
      const { error } = await db().from("shootouts").update({ featured: false }).neq("id", s.id).eq("featured", true);
      if (error) throw error;
    }
    const { error } = await db()
      .from("shootouts")
      .update({
        name,
        season: input.season,
        season_label: input.seasonLabel.trim().slice(0, 20),
        slug,
        format: input.format.trim().slice(0, 120),
        flight_names: flightNames,
        flight_size: input.flightSize,
        rounds,
        rules: input.rules.slice(0, 20_000),
        contact: input.contact.trim().slice(0, 300),
        published: input.published,
        featured: input.featured,
        updated_at: new Date().toISOString(),
        updated_by: me.email,
      })
      .eq("id", s.id);
    if (error) throw error;
    const updated = await load(s.id);
    const cleared = await sweep(updated);
    await logActivity({
      actor: me.email,
      app: "shootout",
      action: "shootout.settings",
      target: `${name} ${updated.seasonLabel}`,
      detail: { published: input.published, featured: input.featured, cleared },
    });
    refresh(s);
    refresh(updated);
    return { ok: true, value: { cleared } };
  } catch (e) {
    return fail(e, "Couldn't save the settings.");
  }
}

export interface TeamInput {
  /** Existing team id — keeps its results when it moves place. */
  id: string | null;
  seed: number;
  players: [Player, Player];
}

/** Replace one flight's draw. Teams keep their results unless their match changed. */
export async function saveFlight(id: string, flight: number, input: TeamInput[]): Promise<ActionResult<{ cleared: number }>> {
  try {
    const me = await assertApp("shootout", ["admin"]);
    const s = await load(id);
    if (flight < 1 || flight > s.flightNames.length) throw new Error("That flight isn't in this Shootout.");
    const seen = new Set<number>();
    const rows = input
      .filter((t) => t.players.some((p) => p.last.trim() || p.first.trim()))
      .map((t) => {
        if (!Number.isInteger(t.seed) || t.seed < 1 || t.seed > s.flightSize) throw new Error(`Places run from 1 to ${s.flightSize}.`);
        if (seen.has(t.seed)) throw new Error(`Place ${t.seed} has two teams.`);
        seen.add(t.seed);
        const ps = t.players.map((p, i) => {
          const first = p.first.trim().slice(0, 60);
          const last = p.last.trim().slice(0, 60);
          if (!last) throw new Error(`Place ${t.seed}: player ${i + 1} needs a last name.`);
          const email = (p.email ?? "").trim().toLowerCase();
          if (email && !EMAIL_RE.test(email)) throw new Error(`Place ${t.seed}: "${email}" isn't an email address.`);
          return { first, last, email: email || null };
        });
        return {
          id: t.id,
          shootout_id: s.id,
          flight,
          seed: t.seed,
          p1_first: ps[0].first,
          p1_last: ps[0].last,
          p1_email: ps[0].email,
          p2_first: ps[1].first,
          p2_last: ps[1].last,
          p2_email: ps[1].email,
        };
      });

    const existing = (await getTeams(s.id)).filter((t) => t.flight === flight);
    const keep = new Set(rows.map((r) => r.id).filter(Boolean));
    const gone = existing.filter((t) => !keep.has(t.id)).map((t) => t.id);
    const supa = db();
    if (gone.length) {
      const { error } = await supa.from("teams").delete().in("id", gone);
      if (error) throw error;
    }
    // Park the kept teams on high places first, so swapping two teams' places
    // never trips the one-team-per-place rule halfway through.
    const kept = rows.filter((r) => r.id);
    for (const [i, r] of kept.entries()) {
      const { error } = await supa
        .from("teams")
        .update({ seed: 1000 + i })
        .eq("id", r.id!)
        .eq("shootout_id", s.id);
      if (error) throw error;
    }
    for (const r of kept) {
      const { id: teamId, ...fields } = r;
      // Only this Shootout's teams: an id from another one changes nothing.
      const { error } = await supa.from("teams").update(fields).eq("id", teamId!).eq("shootout_id", s.id);
      if (error) throw error;
    }
    const fresh = rows.filter((r) => !r.id).map((r) => ({ ...r, id: undefined }));
    if (fresh.length) {
      const { error } = await supa.from("teams").insert(fresh);
      if (error) throw error;
    }
    const cleared = await sweep(s);
    await logActivity({
      actor: me.email,
      app: "shootout",
      action: "teams.save",
      target: `${s.name} ${s.seasonLabel}`,
      detail: { flight: s.flightNames[flight - 1], teams: rows.length, removed: gone.length, cleared },
    });
    refresh(s);
    return { ok: true, value: { cleared } };
  } catch (e) {
    return fail(e, "Couldn't save the teams.");
  }
}

export async function deleteShootout(id: string, confirm: string): Promise<ActionResult> {
  try {
    const me = await assertApp("shootout", ["admin"]);
    const s = await load(id);
    if (confirm.trim().toLowerCase() !== "delete") throw new Error('Type "delete" to confirm.');
    const { error } = await db().from("shootouts").delete().eq("id", s.id);
    if (error) throw error;
    await logActivity({ actor: me.email, app: "shootout", action: "shootout.delete", target: `${s.name} ${s.seasonLabel}` });
    refresh(s);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't delete the Shootout.");
  }
}
