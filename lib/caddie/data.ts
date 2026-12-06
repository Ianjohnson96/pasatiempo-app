import { createAdminClient } from "@/lib/supabase/admin";
import { allRows } from "@/lib/supabase/all-rows";
import {
  summariseLedger,
  type LedgerEvent,
  type LedgerRow,
} from "./ledger";
import {
  rowToAssignment,
  rowToAway,
  rowToCaddie,
  rowToLoop,
  rowToTier,
  type AssignmentRec,
  type AvailabilityStatus,
  type AwayPeriod,
  type CaddieRec,
  type DefaultSlot,
  type ResolvedDay,
  type CaddieSettings,
  type SmsChannels,
  prefersNot,
  type JobRelease,
  type CrewMember,
  type LoopRec,
  type LoopStatus,
  type LoopType,
  type LoopWithCrew,
  type TierRec,
  type Waterfall,
  type RateCard,
  type TimeSlot,
} from "./types";

// Read-side queries. Server components call these; everything runs through the
// schema-pinned service_role client, so the browser never touches these tables.

const DEFAULT_TZ = "America/Los_Angeles";

// ---------------------------------------------------------------------------
// Time helpers.
//
// Tee times are timestamptz. The Pro Shop thinks in course-local time, so every
// day boundary and every displayed hour has to be converted through the course
// timezone — not the server's, which on Vercel is UTC. Getting this wrong shifts
// the whole sheet by seven hours, which is the classic version of this bug.
// ---------------------------------------------------------------------------

// Milliseconds to add to a wall-clock-read-as-UTC value to get the real instant.
function offsetMs(at: Date, tz: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const asUTC = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour) % 24,
    Number(parts.minute),
    Number(parts.second),
  );
  return at.getTime() - asUTC;
}

/** The UTC instant of local midnight on `day` ("yyyy-mm-dd") in `tz`. */
export function zonedMidnight(day: string, tz: string = DEFAULT_TZ): Date {
  const naive = new Date(`${day}T00:00:00Z`);
  // Two passes: the first offset is read at UTC midnight, which can fall on the
  // wrong side of a DST change; re-reading at the corrected instant settles it.
  const once = new Date(naive.getTime() + offsetMs(naive, tz));
  return new Date(naive.getTime() + offsetMs(once, tz));
}

/**
 * The UTC instant of a course-local wall-clock time, e.g. 6pm on the 31st.
 *
 * Same two-pass correction as zonedMidnight, and for the same reason: adding
 * eighteen hours to midnight is an hour wrong on the day the clocks change,
 * and a release time an hour out is the kind of bug nobody notices until the
 * one night it matters.
 */
export function zonedTime(day: string, hhmm: string, tz: string = DEFAULT_TZ): Date {
  const naive = new Date(`${day}T${hhmm}:00Z`);
  const once = new Date(naive.getTime() + offsetMs(naive, tz));
  return new Date(naive.getTime() + offsetMs(once, tz));
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Half-open [from, to) covering one course-local day, as ISO strings. */
export function dayRange(day: string, tz: string = DEFAULT_TZ) {
  return {
    from: zonedMidnight(day, tz).toISOString(),
    to: zonedMidnight(addDays(day, 1), tz).toISOString(),
  };
}

/** Today's date in the course timezone, as "yyyy-mm-dd". */
export function courseToday(tz: string = DEFAULT_TZ): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** The course-local hour (0-23) of an ISO instant. */
export function localHour(iso: string, tz: string = DEFAULT_TZ): number {
  return (
    Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hour12: false,
        hour: "2-digit",
      }).format(new Date(iso)),
    ) % 24
  );
}

/** "7:42 AM" in course-local time. */
export function formatTee(iso: string, tz: string = DEFAULT_TZ): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** "Saturday, September 20" in course-local time. */
export function formatDay(day: string, tz: string = DEFAULT_TZ): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(zonedMidnight(day, tz));
}

/** Which availability slot a tee time falls in. */
export function slotForTee(iso: string, tz: string = DEFAULT_TZ): TimeSlot {
  return localHour(iso, tz) < 12 ? "AM" : "PM";
}

export function formatRate(cents: number | null): string {
  if (cents == null) return "—";
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function getSettings(): Promise<CaddieSettings> {
  const supa = createAdminClient("caddie");
  const { data, error } = await supa
    .from("settings")
    .select("data")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;

  const d = (data?.data ?? {}) as Record<string, unknown>;
  return {
    courseTimezone: String(d.course_timezone ?? DEFAULT_TZ),
    offerExpiryMinutes: Number(d.offer_expiry_minutes ?? 30),
    broadcastExpiryMinutes: Number(d.broadcast_expiry_minutes ?? 20),
    reminderHoursBefore: Number(d.reminder_hours_before ?? 12),
    overlapGuardHours: Number(d.overlap_guard_hours ?? 4),
    sessionDays: Number(d.session_days ?? 90),
    // A week. The handout gets printed and handed over, so the link has to
    // outlive the walk to the car park.
    inviteMinutes: Number(d.invite_minutes ?? 10080),
    availabilityMonths: Number(d.availability_months ?? 3),
    emailEnabled: Boolean(d.email_enabled ?? true),
    smsEnabled: Boolean(d.sms_enabled ?? false),
    sms: readSmsChannels(d.sms),
    rates: (d.rates ?? {}) as RateCard,
    waterfall: readWaterfall(d.waterfall),
    dropLateHours: num(d.drop_late_hours, 24),
    dropSameDayHours: num(d.drop_same_day_hours, 4),
    completeAfterHours: num(d.complete_after_hours, 6),
    claimLimit: num(d.claim_limit, 0),
    dropAlertEmails: Array.isArray(d.drop_alert_emails)
      ? (d.drop_alert_emails as unknown[]).map(String).filter(Boolean)
      : [],
    release: readRelease(d.release),
    // On unless switched off: it existed before the switch did.
    fairShareEnabled: d.fair_share_enabled !== false,
  };
}

/** A stored number, or the default when it is missing or not a number. */
function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return v == null || !Number.isFinite(n) ? fallback : n;
}

/** The job-release rules, every part off unless the shop has turned it on. */
export function readRelease(v: unknown): JobRelease {
  const r = (v ?? {}) as Record<string, unknown>;
  const time = typeof r.time === "string" && /^\d{2}:\d{2}$/.test(r.time) ? r.time : "18:00";
  return {
    enabled: r.enabled === true,
    daysBefore: num(r.daysBefore, 1),
    time,
    horizonDays: num(r.horizonDays, 0),
    priorityEnabled: r.priorityEnabled === true,
    priorityMinLeadHours: num(r.priorityMinLeadHours, 48),
    priorityMinutes: num(r.priorityMinutes, 30),
  };
}

/** Offers and reminders by text unless switched off; board blasts only if asked. */
function readSmsChannels(v: unknown): SmsChannels {
  const r = (v ?? {}) as Record<string, unknown>;
  return {
    offers: r.offers !== false,
    reminders: r.reminders !== false,
    board: r.board === true,
  };
}

/** Defaults matter here: a half-written settings row must not escalate. */
function readWaterfall(raw: unknown): Waterfall {
  const w = (raw ?? {}) as Record<string, unknown>;
  return {
    enabled: Boolean(w.enabled),
    urgentWithinHours: Number(w.urgentWithinHours ?? 12),
    urgentMinutes: Number(w.urgentMinutes ?? 10),
    soonWithinHours: Number(w.soonWithinHours ?? 48),
    soonMinutes: Number(w.soonMinutes ?? 30),
    laterMinutes: Number(w.laterMinutes ?? 120),
  };
}

// ---------------------------------------------------------------------------
// Caddies
// ---------------------------------------------------------------------------

export async function listCaddies(): Promise<CaddieRec[]> {
  const supa = createAdminClient("caddie");
  const { data, error } = await supa
    .from("caddies")
    .select("*, tiers(name, sort_order)")
    .order("full_name", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(flattenCaddie);
}

/**
 * Fold the joined tier onto the caddie row.
 *
 * PostgREST nests an embedded table under its own key; the mapper wants flat
 * snake_case, and every caller wants the tier name without a second lookup.
 */
function flattenCaddie(row: Record<string, unknown>): CaddieRec {
  const tier = row.tiers as { name?: string; sort_order?: number } | null;
  return rowToCaddie({
    ...row,
    tier_name: tier?.name ?? null,
    tier_order: typeof tier?.sort_order === "number" ? tier.sort_order : 9999,
  });
}

/** Every tier, in dispatch order. */
export async function listTiers(): Promise<TierRec[]> {
  const supa = createAdminClient("caddie");
  const { data, error } = await supa
    .from("tiers")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(rowToTier);
}

/** How many caddies sit in each tier, for the tiers page. */
export async function caddieCountByTier(): Promise<Map<string, number>> {
  const supa = createAdminClient("caddie");
  const { data, error } = await supa
    .from("caddies")
    .select("tier_id")
    .eq("status", "Active");
  if (error) throw error;

  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    const id = row.tier_id ? String(row.tier_id) : "none";
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/**
 * Whether we can actually reach a caddie, and how.
 *
 * The number that decides whether "Call all" is a tool or a formality. A blast
 * that reaches five of eighteen is worse than none, because the shop rings the
 * other thirteen anyway and then stops trusting the button entirely.
 */
export interface CaddieReach {
  /** Phones signed up for job alerts. Zero means a post never reaches them. */
  devices: number;
  hasPhone: boolean;
  hasEmail: boolean;
  /** Has a number and has agreed to texts, and has not replied STOP since. */
  texts: boolean;
  /** Last time they opened the portal, or null if they never have. */
  lastSeenAt: string | null;
}

export async function caddieReach(): Promise<Map<string, CaddieReach>> {
  const supa = createAdminClient("caddie");

  const [caddies, subs, sessions] = await Promise.all([
    supa
      .from("caddies")
      .select("id, phone, email, sms_opt_in, sms_opt_out_at")
      .eq("status", "Active"),
    supa.from("push_subscriptions").select("caddie_id"),
    supa
      .from("sessions")
      .select("caddie_id, last_seen_at")
      .is("revoked_at", null),
  ]);
  for (const r of [caddies, subs, sessions]) {
    if (r.error) throw r.error;
  }

  const deviceCount = new Map<string, number>();
  for (const row of subs.data ?? []) {
    const id = String(row.caddie_id);
    deviceCount.set(id, (deviceCount.get(id) ?? 0) + 1);
  }

  const lastSeen = new Map<string, string>();
  for (const row of sessions.data ?? []) {
    const id = String(row.caddie_id);
    const at = row.last_seen_at ? String(row.last_seen_at) : null;
    if (!at) continue;
    const best = lastSeen.get(id);
    if (!best || at > best) lastSeen.set(id, at);
  }

  const out = new Map<string, CaddieReach>();
  for (const row of caddies.data ?? []) {
    const id = String(row.id);
    out.set(id, {
      devices: deviceCount.get(id) ?? 0,
      hasPhone: Boolean(row.phone),
      hasEmail: Boolean(row.email),
      texts: Boolean(row.phone) && Boolean(row.sms_opt_in) && !row.sms_opt_out_at,
      lastSeenAt: lastSeen.get(id) ?? null,
    });
  }
  return out;
}

/**
 * How many active caddies a posted loop would actually notify.
 *
 * Texts count only when texting is live for job-board posts — a caddie who
 * agreed to texts but whose texts are switched off is not reached by a post.
 */
export function alertCoverage(
  reach: Map<string, CaddieReach>,
  textsReachBoard = false,
): {
  reachable: number;
  total: number;
} {
  let reachable = 0;
  for (const r of reach.values()) {
    if (r.devices > 0 || (textsReachBoard && r.texts)) reachable += 1;
  }
  return { reachable, total: reach.size };
}

/** What one caddie said about one day. */
export interface DayAvailability {
  slot: TimeSlot;
  status: AvailabilityStatus;
}

// ---------------------------------------------------------------------------
// Resolving availability
//
// Three layers, most specific first: an away period beats a day override,
// which beats the usual week, and nothing at all means genuinely unknown.
// Kept pure so the precedence can be tested rather than trusted.
// ---------------------------------------------------------------------------

/** One caddie's standing pattern, keyed by weekday (0 = Sunday). */
export type UsualWeek = Map<number, DefaultSlot>;

/** Weekday of a "yyyy-mm-dd" date, read as a plain calendar date. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function resolveDay(
  date: string,
  opts: {
    away?: AwayPeriod[];
    override?: DayAvailability;
    usual?: UsualWeek;
  },
): ResolvedDay {
  // 1. Away wins outright. Someone in Mexico is not available because their
  //    usual week says Saturdays.
  const away = (opts.away ?? []).find(
    (a) => date >= a.startsOn && date <= a.endsOn,
  );
  if (away) {
    return {
      slot: null,
      status: "Unavailable",
      source: "away",
      reason: away.reason || "Away",
    };
  }

  // 2. Something they said about this specific day.
  const day = opts.override;
  if (day) {
    return day.status === "Available"
      ? { slot: day.slot, status: "Available", source: "day" }
      : { slot: null, status: day.status, source: "day" };
  }

  // 3. Their usual week.
  const usual = opts.usual?.get(weekdayOf(date));
  if (usual) {
    return usual === "Off"
      ? { slot: null, status: "Unavailable", source: "usual" }
      : { slot: usual, status: "Available", source: "usual" };
  }

  return { slot: null, status: "Unknown", source: "none" };
}

/** Does a resolved day cover a loop teeing off in `slot`? */
export function resolvedCovers(day: ResolvedDay, slot: TimeSlot): boolean {
  if (day.status !== "Available" || !day.slot) return false;
  return day.slot === "All Day" || day.slot === slot;
}

/**
 * Everyone's resolved availability for one course-local day.
 *
 * Reads all three layers and folds them, so callers get a single answer per
 * caddie and never have to remember that an away period outranks a pattern.
 */
export async function availabilityFor(
  day: string,
): Promise<Map<string, ResolvedDay>> {
  const supa = createAdminClient("caddie");

  const [overrides, defaults, aways] = await Promise.all([
    supa
      .from("availability")
      .select("caddie_id, time_slot, status")
      .eq("date", day),
    supa
      .from("availability_defaults")
      .select("caddie_id, weekday, slot")
      .eq("weekday", weekdayOf(day)),
    supa
      .from("away_periods")
      .select("*")
      .lte("starts_on", day)
      .gte("ends_on", day),
  ]);

  for (const r of [overrides, defaults, aways]) {
    if (r.error) throw r.error;
  }

  const byCaddieOverride = new Map<string, DayAvailability>();
  for (const row of overrides.data ?? []) {
    const id = String(row.caddie_id);
    const entry: DayAvailability = {
      slot: row.time_slot as TimeSlot,
      status: row.status as AvailabilityStatus,
    };
    const existing = byCaddieOverride.get(id);
    if (!existing || existing.status === "Pending") {
      byCaddieOverride.set(id, entry);
    }
  }

  const usualByCaddie = new Map<string, UsualWeek>();
  for (const row of defaults.data ?? []) {
    const id = String(row.caddie_id);
    const week = usualByCaddie.get(id) ?? new Map<number, DefaultSlot>();
    week.set(Number(row.weekday), row.slot as DefaultSlot);
    usualByCaddie.set(id, week);
  }

  const awayByCaddie = new Map<string, AwayPeriod[]>();
  for (const row of aways.data ?? []) {
    const a = rowToAway(row);
    awayByCaddie.set(a.caddieId, [...(awayByCaddie.get(a.caddieId) ?? []), a]);
  }

  // Union of everyone who has said anything at all about this day.
  const ids = new Set([
    ...byCaddieOverride.keys(),
    ...usualByCaddie.keys(),
    ...awayByCaddie.keys(),
  ]);

  const out = new Map<string, ResolvedDay>();
  for (const id of ids) {
    out.set(
      id,
      resolveDay(day, {
        away: awayByCaddie.get(id),
        override: byCaddieOverride.get(id),
        usual: usualByCaddie.get(id),
      }),
    );
  }
  return out;
}

/** One caddie's standing weekly pattern. */
export async function usualWeekFor(caddieId: string): Promise<UsualWeek> {
  const supa = createAdminClient("caddie");
  const { data, error } = await supa
    .from("availability_defaults")
    .select("weekday, slot")
    .eq("caddie_id", caddieId);
  if (error) throw error;

  const week: UsualWeek = new Map();
  for (const row of data ?? []) {
    week.set(Number(row.weekday), row.slot as DefaultSlot);
  }
  return week;
}

/** One caddie's away periods that touch a range, soonest first. */
export async function awayPeriodsFor(
  caddieId: string,
  from?: string,
): Promise<AwayPeriod[]> {
  const supa = createAdminClient("caddie");
  let q = supa
    .from("away_periods")
    .select("*")
    .eq("caddie_id", caddieId)
    .order("starts_on", { ascending: true });
  if (from) q = q.gte("ends_on", from);

  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(rowToAway);
}

/** One caddie's own submissions across a date range, keyed by "yyyy-mm-dd". */
export async function availabilityForRange(
  caddieId: string,
  from: string,
  to: string,
): Promise<Map<string, DayAvailability>> {
  const supa = createAdminClient("caddie");
  const { data, error } = await supa
    .from("availability")
    .select("date, time_slot, status")
    .eq("caddie_id", caddieId)
    .gte("date", from)
    .lte("date", to);
  if (error) throw error;

  const byDay = new Map<string, DayAvailability>();
  for (const row of data ?? []) {
    byDay.set(String(row.date), {
      slot: row.time_slot as TimeSlot,
      status: row.status as AvailabilityStatus,
    });
  }
  return byDay;
}

// ---------------------------------------------------------------------------
// Loops
// ---------------------------------------------------------------------------

/** Every loop on one course-local day, each with everyone offered it. */
export async function loopsForDay(
  day: string,
  tz: string = DEFAULT_TZ,
): Promise<LoopWithCrew[]> {
  const { from, to } = dayRange(day, tz);
  return loopsWithCrewBetween(from, to);
}

/**
 * Every loop between two instants, in tee-time order, each with its whole
 * crew — accepted, pending, declined and dropped alike, so a list of jobs can
 * show who is on it and who handed it back.
 */
export async function loopsWithCrewBetween(
  from: string,
  to: string,
): Promise<LoopWithCrew[]> {
  const supa = createAdminClient("caddie");

  // Paged, and the crews read 100 loops at a time: half a year of loops is
  // past Supabase's 1000-row cap, and every loop id in one .in() list would
  // be a URL too long to send.
  const { data: loopRows, error: loopErr } = await allRows((a, b) =>
    supa
      .from("loops")
      .select("*")
      .gte("tee_time", from)
      .lt("tee_time", to)
      .order("tee_time", { ascending: true })
      .order("id")
      .range(a, b),
  );
  if (loopErr) throw new Error(loopErr.message);

  const loops = loopRows.map(rowToLoop);
  if (loops.length === 0) return [];

  const ids = loops.map((l) => l.id);
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const [crews, caddies] = await Promise.all([
    Promise.all(
      chunks.map((c) =>
        allRows((a, b) =>
          supa
            .from("assignments")
            .select("*")
            .in("loop_id", c)
            .order("offered_at", { ascending: true })
            .order("id")
            .range(a, b),
        ),
      ),
    ),
    listCaddies(),
  ]);
  const failed = crews.find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);
  const asgRows = crews.flatMap((r) => r.data);

  const byId = new Map(caddies.map((c) => [c.id, c]));

  const crewByLoop = new Map<string, CrewMember[]>();
  for (const row of asgRows ?? []) {
    const a = rowToAssignment(row);
    const caddie = byId.get(a.caddieId);
    if (!caddie) continue;
    const list = crewByLoop.get(a.loopId) ?? [];
    list.push({ ...a, caddie });
    crewByLoop.set(a.loopId, list);
  }

  return loops.map((loop) => ({ loop, crew: crewByLoop.get(loop.id) ?? [] }));
}

export async function getLoop(id: string): Promise<LoopRec | null> {
  const supa = createAdminClient("caddie");
  const { data, error } = await supa
    .from("loops")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ? rowToLoop(data) : null;
}

/**
 * Flip offers whose window has closed from Pending to Expired.
 *
 * Called when the dispatch board loads, not only from the nightly cron: a
 * Vercel Hobby plan allows one cron a day, and an offer window is twenty
 * minutes. The database already refuses a late acceptance, so nothing is at
 * risk either way — but a board showing "waiting on an answer" for an offer
 * that died an hour ago is actively misleading about who still needs ringing.
 *
 * Returns how many it closed. Cheap and idempotent: one indexed UPDATE that
 * matches nothing on the common path.
 */
export async function expireStaleOffers(): Promise<number> {
  const supa = createAdminClient("caddie");
  const { data, error } = await supa.rpc("expire_stale_offers");
  if (error) throw error;
  return Number(data ?? 0);
}

/**
 * Loops posted to the open job board that this caddie could still take.
 *
 * Excludes anything they have already been offered or turned down, so the
 * board is only things they can act on.
 */
export async function openBoardLoops(caddieId: string): Promise<LoopRec[]> {
  const supa = createAdminClient("caddie");

  const { data: rows, error } = await supa
    .from("loops")
    .select("*")
    .eq("open_board", true)
    // Only jobs that have opened: past their release time, inside the
    // horizon, and not being held for next-up. See lib/caddie/release.ts.
    .not("board_announced_at", "is", null)
    .in("status", ["Unassigned", "Partially Assigned"])
    .gte("tee_time", new Date().toISOString())
    .order("tee_time", { ascending: true });
  if (error) throw error;

  const loops = (rows ?? []).map(rowToLoop);
  if (loops.length === 0) return [];

  const { data: mine, error: mineErr } = await supa
    .from("assignments")
    .select("loop_id")
    .eq("caddie_id", caddieId)
    .in(
      "loop_id",
      loops.map((l) => l.id),
    );
  if (mineErr) throw mineErr;

  const seen = new Set((mine ?? []).map((r) => String(r.loop_id)));
  return loops.filter((l) => !seen.has(l.id));
}

/**
 * Every caddie's submissions across a date range, for the Pro Shop's week view.
 * Keyed caddie id -> "yyyy-mm-dd".
 */
export async function availabilityBetween(
  from: string,
  to: string,
): Promise<Map<string, Map<string, ResolvedDay>>> {
  const supa = createAdminClient("caddie");

  const [overrides, defaults, aways] = await Promise.all([
    supa
      .from("availability")
      .select("caddie_id, date, time_slot, status")
      .gte("date", from)
      .lte("date", to),
    supa.from("availability_defaults").select("caddie_id, weekday, slot"),
    supa
      .from("away_periods")
      .select("*")
      .lte("starts_on", to)
      .gte("ends_on", from),
  ]);
  for (const r of [overrides, defaults, aways]) {
    if (r.error) throw r.error;
  }

  const overrideBy = new Map<string, Map<string, DayAvailability>>();
  for (const row of overrides.data ?? []) {
    const id = String(row.caddie_id);
    const byDay = overrideBy.get(id) ?? new Map<string, DayAvailability>();
    byDay.set(String(row.date), {
      slot: row.time_slot as TimeSlot,
      status: row.status as AvailabilityStatus,
    });
    overrideBy.set(id, byDay);
  }

  const usualBy = new Map<string, UsualWeek>();
  for (const row of defaults.data ?? []) {
    const id = String(row.caddie_id);
    const week = usualBy.get(id) ?? new Map<number, DefaultSlot>();
    week.set(Number(row.weekday), row.slot as DefaultSlot);
    usualBy.set(id, week);
  }

  const awayBy = new Map<string, AwayPeriod[]>();
  for (const row of aways.data ?? []) {
    const a = rowToAway(row);
    awayBy.set(a.caddieId, [...(awayBy.get(a.caddieId) ?? []), a]);
  }

  const ids = new Set([
    ...overrideBy.keys(),
    ...usualBy.keys(),
    ...awayBy.keys(),
  ]);

  // Walk the range once per caddie so the grid shows the same answer the
  // dispatch board would give, patterns and holidays included.
  const dates: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);

  const grid = new Map<string, Map<string, ResolvedDay>>();
  for (const id of ids) {
    const byDay = new Map<string, ResolvedDay>();
    for (const date of dates) {
      const r = resolveDay(date, {
        away: awayBy.get(id),
        override: overrideBy.get(id)?.get(date),
        usual: usualBy.get(id),
      });
      if (r.source !== "none") byDay.set(date, r);
    }
    if (byDay.size > 0) grid.set(id, byDay);
  }
  return grid;
}

/** One job as the month calendar draws it. */
export interface LoopSummary {
  id: string;
  teeTime: string;
  teeLabel: string;
  playerName: string;
  loopType: LoopType;
  status: LoopStatus;
  accepted: number;
  required: number;
}

/**
 * Every loop in a range, grouped by course-local day, with how many caddies
 * have actually accepted.
 *
 * The calendar shows the jobs themselves rather than a tally, because "three
 * loops" and "the 7:40, the 8:10 and the 2pm, one of them still short" are
 * different amounts of information when you are deciding where to spend the
 * afternoon ringing round.
 */
export async function loopsBetweenByDay(
  from: string,
  to: string,
  tz: string = DEFAULT_TZ,
): Promise<Map<string, LoopSummary[]>> {
  const supa = createAdminClient("caddie");

  const { data: loopRows, error } = await supa
    .from("loops")
    .select("*")
    .gte("tee_time", zonedMidnight(from, tz).toISOString())
    .lt("tee_time", zonedMidnight(addDays(to, 1), tz).toISOString())
    .order("tee_time", { ascending: true });
  if (error) throw error;

  const loops = (loopRows ?? []).map(rowToLoop);
  if (loops.length === 0) return new Map();

  const { data: asgRows, error: asgErr } = await supa
    .from("assignments")
    .select("loop_id, confirmation_status")
    .in(
      "loop_id",
      loops.map((l) => l.id),
    );
  if (asgErr) throw asgErr;

  const acceptedByLoop = new Map<string, number>();
  for (const row of asgRows ?? []) {
    if (String(row.confirmation_status) !== "Accepted") continue;
    const id = String(row.loop_id);
    acceptedByLoop.set(id, (acceptedByLoop.get(id) ?? 0) + 1);
  }

  const asCourseDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const out = new Map<string, LoopSummary[]>();
  for (const loop of loops) {
    const date = asCourseDate.format(new Date(loop.teeTime));
    const list = out.get(date) ?? [];
    list.push({
      id: loop.id,
      teeTime: loop.teeTime,
      teeLabel: formatTee(loop.teeTime, tz),
      playerName: loop.playerName,
      loopType: loop.loopType,
      status: loop.status,
      accepted: acceptedByLoop.get(loop.id) ?? 0,
      required: loop.caddiesRequired,
    });
    out.set(date, list);
  }
  return out;
}

/** Booking id -> party name, for showing which loops belong together. */
export async function bookingNames(
  ids: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();

  const supa = createAdminClient("caddie");
  const { data, error } = await supa
    .from("bookings")
    .select("id, name")
    .in("id", unique);
  if (error) throw error;

  return new Map((data ?? []).map((r) => [String(r.id), String(r.name)]));
}

/**
 * Which of these loops have already teed off.
 *
 * Lives here rather than in the page because reading the clock inside a
 * component body is impure, and React's lint rules are right to say so even
 * when the component only ever renders on the server.
 */
export function pastLoopIds(loops: LoopWithCrew[]): string[] {
  const now = Date.now();
  return loops
    .filter(({ loop }) => new Date(loop.teeTime).getTime() < now)
    .map(({ loop }) => loop.id);
}

/** An offer or booking the caddie still has a stake in. */
export interface OpenWork {
  assignment: AssignmentRec;
  loop: LoopRec;
  /**
   * The tee time has passed. The list reaches six hours back so a caddie can
   * still see the loop they are on, but a loop under way can no longer be
   * handed back — at that point it is a no-show, not a drop.
   */
  started: boolean;
}

/**
 * Everything one caddie is currently on the hook for: offers awaiting an answer
 * and loops they have accepted.
 *
 * A loop stays on the list until six hours past its tee time, so a caddie can
 * still check what they are on during the round.
 */
export async function openWorkFor(caddieId: string): Promise<OpenWork[]> {
  const supa = createAdminClient("caddie");

  // Accepted assignments stay Accepted after the loop is played, so the
  // loop's date is filtered in the same query (a join), not by fetching every
  // one the caddie has ever had.
  const cutoff = new Date(Date.now() - 6 * 3_600_000).toISOString();
  const { data: rows, error } = await supa
    .from("assignments")
    .select("*, loops!inner(*)")
    .eq("caddie_id", caddieId)
    .in("confirmation_status", ["Pending", "Accepted"])
    .neq("loops.status", "Cancelled")
    .gte("loops.tee_time", cutoff)
    .order("offered_at", { ascending: false });
  if (error) throw error;

  const assignments = (rows ?? []).map(rowToAssignment);
  if (assignments.length === 0) return [];
  const loopsById = new Map(
    (rows ?? []).map((r) => {
      const loop = rowToLoop(r.loops as unknown as Parameters<typeof rowToLoop>[0]);
      return [loop.id, loop];
    }),
  );

  const now = Date.now();
  return assignments
    .filter((a) => loopsById.has(a.loopId))
    .map((a) => {
      const loop = loopsById.get(a.loopId)!;
      return {
        assignment: a,
        loop,
        started: new Date(loop.teeTime).getTime() <= now,
      };
    })
    .sort((x, y) => x.loop.teeTime.localeCompare(y.loop.teeTime));
}

// ---------------------------------------------------------------------------
// Dispatch ranking
// ---------------------------------------------------------------------------

/**
 * The candidate's standing for THIS loop's half of the day: null when they
 * never answered, "Available" only when what they said covers this tee time.
 * An AM-only caddie reads as unavailable for an afternoon loop.
 */
function verdict(
  entry: ResolvedDay | undefined,
  slot: TimeSlot,
): AvailabilityStatus | null {
  // No row at all and an explicit "Unknown" are the same thing to the board:
  // nobody has told us anything.
  if (!entry || entry.status === "Unknown") return null;
  if (entry.status === "Pending") return "Pending";
  return resolvedCovers(entry, slot) ? "Available" : "Unavailable";
}

export interface Candidate {
  caddie: CaddieRec;
  /** Their standing for this loop's tee time, or null if they never answered. */
  availability: AvailabilityStatus | null;
  /** Already offered this loop (any outcome). */
  alreadyOffered: boolean;
  /** Holds an accepted loop close enough to collide with this tee time. */
  conflict: boolean;
  /** Has said they would rather not take this kind of loop. */
  prefersNot: boolean;
}

/**
 * Who to offer a loop to, best first.
 *
 * Order: caddies who said they are Available, then those happy with this kind
 * of loop, then by seniority tier, then by who has waited longest for work.
 * Conflicts and caddies already asked sink to the bottom rather than
 * disappearing — the shop should be able to see them and override. A
 * preference is weighed inside availability, not above it: a caddie who is
 * free but would rather not carry doubles is a better call than one who never
 * said whether they are free at all.
 */
export function rankCandidates(
  loop: LoopRec,
  caddies: CaddieRec[],
  dayLoops: LoopWithCrew[],
  availability: Map<string, ResolvedDay>,
  overlapGuardHours: number,
): Candidate[] {
  const teeMs = new Date(loop.teeTime).getTime();
  const guardMs = overlapGuardHours * 3_600_000;
  const loopSlot = slotForTee(loop.teeTime);

  const offeredHere = new Set(
    (dayLoops.find((d) => d.loop.id === loop.id)?.crew ?? []).map(
      (c) => c.caddieId,
    ),
  );

  // Caddies holding an accepted loop inside the guard window.
  const conflicted = new Set<string>();
  for (const { loop: other, crew } of dayLoops) {
    if (other.id === loop.id || other.status === "Cancelled") continue;
    if (Math.abs(new Date(other.teeTime).getTime() - teeMs) > guardMs) continue;
    for (const c of crew) {
      if (c.confirmationStatus === "Accepted") conflicted.add(c.caddieId);
    }
  }

  return caddies
    .filter((c) => c.status === "Active")
    .map<Candidate>((caddie) => ({
      caddie,
      availability: verdict(availability.get(caddie.id), loopSlot),
      alreadyOffered: offeredHere.has(caddie.id),
      conflict: conflicted.has(caddie.id),
      prefersNot: prefersNot(caddie.jobPrefs, loop.loopType),
    }))
    .sort((a, b) => {
      if (a.alreadyOffered !== b.alreadyOffered) return a.alreadyOffered ? 1 : -1;
      if (a.conflict !== b.conflict) return a.conflict ? 1 : -1;

      const av = (c: Candidate) =>
        c.availability === "Available" ? 0 : c.availability == null ? 1 : 2;
      if (av(a) !== av(b)) return av(a) - av(b);

      if (a.prefersNot !== b.prefersNot) return a.prefersNot ? 1 : -1;

      const tier = a.caddie.tierOrder - b.caddie.tierOrder;
      if (tier !== 0) return tier;

      // Never worked sorts first, then longest since their last loop.
      return (a.caddie.lastWorkedOn ?? "").localeCompare(
        b.caddie.lastWorkedOn ?? "",
      );
    });
}

// ---------------------------------------------------------------------------
// The fairness ledger
// ---------------------------------------------------------------------------

/**
 * Every assignment in the window, folded into one row per caddie.
 *
 * Read by the ledger screen, which is the caddie master's rather than the
 * counter's — the page carries that gate. The window rolls because a
 * season-long total tells you nothing useful in March: what matters is who has
 * been short lately.
 */
export async function caddieLedger(days = 60): Promise<Map<string, LedgerRow>> {
  const supa = createAdminClient("caddie");
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  const [{ data: rows, error }, settings] = await Promise.all([
    allRows((a, b) =>
      supa
        .from("assignments")
        .select(
          "id, caddie_id, confirmation_status, dropped_at, loops!inner(tee_time, loop_type, status)",
        )
        .gte("loops.tee_time", since)
        .order("id")
        .range(a, b),
    ),
    getSettings(),
  ]);
  if (error) throw new Error(error.message);

  const events: LedgerEvent[] = (rows ?? []).map((r) => {
    const loop = r.loops as unknown as {
      tee_time: string;
      loop_type: LoopType;
      status: string;
    };
    return {
      caddieId: String(r.caddie_id),
      status: String(r.confirmation_status),
      loopType: loop.loop_type,
      teeTime: String(loop.tee_time),
      loopStatus: String(loop.status),
      droppedAt: r.dropped_at ? String(r.dropped_at) : null,
    };
  });

  return summariseLedger(events, settings.rates, {
    lateHours: settings.dropLateHours,
    sameDayHours: settings.dropSameDayHours,
  });
}

// ---------------------------------------------------------------------------
// The jobs list
// ---------------------------------------------------------------------------

export interface JobRow extends LoopWithCrew {
  /** Course-local date, "yyyy-mm-dd", for grouping by day. */
  day: string;
  /** Tee time has passed — nothing can be handed back any more. */
  started: boolean;
}

/**
 * Every job between two course-local days, inclusive, in tee-time order, with
 * its whole crew and the day it falls on at the course.
 *
 * The day and the "has it started" flag are worked out here rather than in
 * the page, so the page never reads the clock while it renders.
 */
export async function jobsBetween(
  fromDay: string,
  toDay: string,
  tz: string = DEFAULT_TZ,
): Promise<JobRow[]> {
  const rows = await loopsWithCrewBetween(
    zonedMidnight(fromDay, tz).toISOString(),
    zonedMidnight(addDays(toDay, 1), tz).toISOString(),
  );

  const asCourseDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const now = Date.now();

  return rows.map((r) => ({
    ...r,
    day: asCourseDate.format(new Date(r.loop.teeTime)),
    started: new Date(r.loop.teeTime).getTime() <= now,
  }));
}
