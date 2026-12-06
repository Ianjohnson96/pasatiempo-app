"use server";

import { isPushSubscription } from "@/lib/push-endpoint";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { alertShopOfDrop } from "./alerts";
import QRCode from "qrcode";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { planBooking } from "./booking";
import { dayRange, formatTee, getSettings } from "./data";
import { resolveOrigin } from "./origin";
import { getCaddieSession, mintInvite, signOutCaddie } from "./session";
import { assertCaddieStaff } from "./auth";
import {
  notifyActiveCaddies,
  notifyCaddies,
  processBoard,
  removePushSubscription,
  savePushSubscription,
} from "./push";
import { sendText, smsConfigured } from "./sms";
import {
  DEFAULT_HOLES,
  LOOP_TYPES,
  SMS_CONSENT_TEXT,
  TEE_INTERVAL_MINUTES,
  rateFor,
  readJobPrefs,
  rowToCaddie,
  rowToLoop,
  type CaddieRec,
  type JobPrefs,
  type SmsChannels,
  type CaddieStatus,
  type ContactMethod,
  type DefaultSlot,
  type GroupNeed,
  type JobRelease,
  type LoopRec,
  type LoopType,
  type Waterfall,
} from "./types";

// Write-side. Every mutation the Pro Shop makes goes through here.
//
// Accept/decline is the exception: it never writes assignments directly, it
// calls the caddie.respond_to_offer() function, which takes the row locks that
// make "first to respond gets the loop" safe. The same function backs the
// caddie's own tap and the inbound SMS webhook, so all three paths agree.

const BOARD_PATH = "/admin/caddie";
const ROSTER_PATH = "/admin/caddie/roster";
const RATES_PATH = "/admin/caddie/rates";

export type Result<T = void> =
  | { ok: true; value: T }
  | { ok: false; error: string };

function fail(e: unknown, fallback: string): { ok: false; error: string } {
  const msg =
    e && typeof e === "object" && "message" in e
      ? String((e as { message: unknown }).message)
      : fallback;
  return { ok: false, error: msg };
}

// Email of the signed-in admin, stamped onto whatever they create.
async function currentEmail(): Promise<string | null> {
  try {
    const supa = await createClient();
    const {
      data: { user },
    } = await supa.auth.getUser();
    return user?.email?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Loops
// ---------------------------------------------------------------------------

export interface LoopInput {
  id?: string;
  /** Course-local day, "yyyy-mm-dd". */
  day: string;
  /** Course-local time, "HH:mm" (24h). */
  time: string;
  playerName: string;
  loopType: LoopType;
  caddiesRequired: number;
  /** Pasatiempo plays 18; the form does not ask. Kept for the odd 9-holer. */
  holes?: number;
  notes: string;
  bookingId?: string | null;
}

/**
 * Create or update a loop.
 *
 * The form collects a course-local day and time; the database stores an
 * instant. The conversion happens here, once, using the course timezone — not
 * in the browser, whose clock may be anywhere.
 */
export async function saveLoop(input: LoopInput): Promise<Result<LoopRec>> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");
    const { courseTimezone } = await getSettings();

    const teeTime = localToInstant(input.day, input.time, courseTimezone);
    if (!teeTime) return { ok: false, error: "That tee time is not a real date." };

    const fields = {
      tee_time: teeTime,
      player_name: input.playerName.trim() || "Unnamed",
      loop_type: input.loopType,
      caddies_required: clamp(input.caddiesRequired, 1, 8),
      holes:
        input.holes && [9, 18, 27, 36].includes(input.holes)
          ? input.holes
          : DEFAULT_HOLES,
      notes: input.notes.trim(),
      booking_id: input.bookingId ?? null,
    };

    if (input.id) {
      const { data, error } = await supa
        .from("loops")
        .update(fields)
        .eq("id", input.id)
        .select("*")
        .single();
      if (error) throw error;
      revalidatePath(BOARD_PATH);
      return { ok: true, value: rowToLoop(data) };
    }

    const { data, error } = await supa
      .from("loops")
      .insert({ ...fields, created_by: await currentEmail() })
      .select("*")
      .single();
    if (error) throw error;
    revalidatePath(BOARD_PATH);
    return { ok: true, value: rowToLoop(data) };
  } catch (e) {
    return fail(e, "Could not save the loop.");
  }
}

export interface GroupInput {
  /** Course-local day, "yyyy-mm-dd". */
  day: string;
  /** Course-local time of the FIRST tee time, "HH:mm" (24h). */
  time: string;
  /** The party — "Whitmore foursome", a member name, an outing. */
  name: string;
  /**
   * What each tee time needs, in order, one entry per group.
   *
   * An empty list means that group is playing without a caddie — which is the
   * point: a party of sixteen where only the first and fourth groups want one
   * is a single booking, not two bookings with a gap nobody can see.
   */
  groups: GroupNeed[][];
  notes: string;
  /** Minutes between tee times. Defaults to the course's ten. */
  intervalMinutes?: number;
  /**
   * Who hears about it, in the same step as booking it.
   *
   * The whole point of this app is not ringing eighteen people one at a time,
   * and booking then hunting for an offer button is two steps where the shop
   * only ever meant one. Defaults to nobody, because entering tomorrow's sheet
   * in bulk should not set off a phone in every pocket.
   */
  send?: BookingSend;
}

/**
 * Who a new job goes to.
 *
 * "everyone" posts it to the job board under the release rules; "tiers" and
 * "caddies" send a real offer — first to answer wins — to just those people.
 */
export type BookingSend =
  | { to: "none" }
  | { to: "everyone" }
  | { to: "tiers"; tierIds: string[] }
  | { to: "caddies"; caddieIds: string[] };

/**
 * Book a party across consecutive tee times in one go.
 *
 * Twelve players wanting forecaddies off the 12:00, 12:10 and 12:20 is one
 * phone call, so it should be one entry — not three trips through the form.
 * The loops share a booking, which is what lets the board show them as the
 * single job they actually are.
 *
 * Each group carries its own list of needs, because a group is rarely one
 * thing: two double bags, or a double and a single, or a double and a
 * forecaddie for the other two. Every need becomes its own loop, so each can
 * be offered, accepted and paid independently, which is how the work is
 * actually done.
 */
export async function createGroupBooking(
  input: GroupInput,
): Promise<
  Result<{ bookingId: string; created: number; offered: number; notified: number }>
> {
  try {
    await assertCaddieStaff();
    const name = input.name.trim();
    if (!name) return { ok: false, error: "The group needs a name." };

    const send: BookingSend = input.send ?? { to: "none" };
    // Checked before anything is booked, so a missed choice never leaves a
    // half-made booking behind.
    if (send.to === "tiers" && send.tierIds.length === 0) {
      return { ok: false, error: "Pick at least one tier to send it to." };
    }
    if (send.to === "caddies" && send.caddieIds.length === 0) {
      return { ok: false, error: "Pick at least one caddie to send it to." };
    }

    const groups = (input.groups ?? []).slice(0, 20);
    if (groups.length === 0) {
      return { ok: false, error: "Add at least one tee time." };
    }
    // A booking where nobody wants a caddie is a tee sheet entry, not a job.
    const totalNeeds = groups.reduce(
      (n, g) => n + g.filter((x) => x.count > 0).length,
      0,
    );
    if (totalNeeds === 0) {
      return {
        ok: false,
        error: "No group wants a caddie. Add at least one before booking.",
      };
    }
    const interval = clamp(
      input.intervalMinutes ?? TEE_INTERVAL_MINUTES,
      1,
      60,
    );

    const supa = createAdminClient("caddie");
    const { courseTimezone } = await getSettings();
    const by = await currentEmail();

    const first = localToInstant(input.day, input.time, courseTimezone);
    if (!first) return { ok: false, error: "That tee time is not a real date." };

    const { data: booking, error: bookingErr } = await supa
      .from("bookings")
      .insert({ name, notes: input.notes.trim(), created_by: by })
      .select("id")
      .single();
    if (bookingErr) throw bookingErr;

    const rows = planBooking({
      startMs: new Date(first).getTime(),
      name,
      groups,
      intervalMinutes: interval,
    }).map((p) => ({
      tee_time: p.teeTime,
      player_name: p.playerName,
      loop_type: p.loopType,
      caddies_required: p.caddiesRequired,
      holes: DEFAULT_HOLES,
      notes: input.notes.trim(),
      booking_id: String(booking.id),
      created_by: by,
      // Only "everyone" goes on the open board. An offer to chosen tiers or
      // caddies is theirs to answer, not a job anyone can claim.
      open_board: send.to === "everyone",
      board_posted_at: send.to === "everyone" ? new Date().toISOString() : null,
    }));

    const { data: inserted, error } = await supa
      .from("loops")
      .insert(rows)
      .select("id, tee_time");
    if (error) throw error;

    const created = (inserted ?? []).map((r) => ({
      id: String(r.id),
      teeTime: String(r.tee_time),
    }));
    let offered = 0;
    let notified = 0;

    if (send.to === "everyone" && created.length > 0) {
      // Through the board's release rules rather than straight to everyone: a
      // job for next month should wait for its release time or go to next-up
      // first, exactly as if it had been posted from the board. With every
      // rule off it opens now, with one notification for the whole booking.
      await processBoard(created.map((l) => l.id));
    } else if ((send.to === "tiers" || send.to === "caddies") && created.length > 0) {
      let caddieIds: string[];
      if (send.to === "tiers") {
        const { data: inTiers, error: tierErr } = await supa
          .from("caddies")
          .select("id")
          .eq("status", "Active")
          .in("tier_id", send.tierIds);
        if (tierErr) throw tierErr;
        caddieIds = (inTiers ?? []).map((c) => String(c.id));
      } else {
        caddieIds = send.caddieIds;
      }
      const res = await offerBooking(created, caddieIds, name, courseTimezone, by, String(booking.id));
      offered = res.caddies;
      notified = res.notified;
    }

    revalidatePath(BOARD_PATH);
    revalidatePath("/caddie");
    return {
      ok: true,
      value: { bookingId: String(booking.id), created: rows.length, offered, notified },
    };
  } catch (e) {
    return fail(e, "Could not book the group.");
  }
}

/**
 * Offer every loop of a new booking to the same caddies, telling each of
 * them once.
 *
 * One notification per caddie for the whole booking, not one per tee time: a
 * party across four tee times offered to eighteen caddies is eighteen pings,
 * not seventy-two. Each loop is still its own offer — first to answer wins,
 * per loop — and the overlap guard stops one caddie taking two of them.
 */
async function offerBooking(
  loops: { id: string; teeTime: string }[],
  caddieIds: string[],
  partyName: string,
  tz: string,
  by: string | null,
  bookingId: string,
): Promise<{ caddies: number; notified: number }> {
  const ids = [...new Set(caddieIds)];
  if (ids.length === 0 || loops.length === 0) return { caddies: 0, notified: 0 };

  const supa = createAdminClient("caddie");
  const settings = await getSettings();
  const broadcast = ids.length > 1;
  const minutes = broadcast ? settings.broadcastExpiryMinutes : settings.offerExpiryMinutes;
  const expires = new Date(Date.now() + minutes * 60_000).toISOString();

  const rows = loops.flatMap((l) =>
    ids.map((caddieId) => ({
      loop_id: l.id,
      caddie_id: caddieId,
      offered_by: by,
      offer_kind: broadcast ? "broadcast" : "direct",
      offer_expires_at: expires,
    })),
  );

  // One insert for the lot: these are brand-new loops and active caddies, so
  // nothing should be refused. If something is, fall back to one at a time
  // so the refusal costs one offer rather than all of them.
  const reached = new Set<string>();
  const { error: batchErr } = await supa.from("assignments").insert(rows);
  if (!batchErr) {
    ids.forEach((id) => reached.add(id));
  } else {
    for (const r of rows) {
      const { error } = await supa.from("assignments").insert(r);
      if (!error) reached.add(r.caddie_id);
    }
  }
  if (reached.size === 0) return { caddies: 0, notified: 0 };

  const first = [...loops].sort((a, b) => a.teeTime.localeCompare(b.teeTime))[0];
  const when = `${new Date(first.teeTime).toLocaleDateString("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
  })} ${formatTee(first.teeTime, tz)}`;
  const more = loops.length > 1 ? ` (${loops.length} tee times)` : "";

  const push = await notifyCaddies([...reached], {
    title: broadcast ? "Loop offered — first to answer" : "Loop offered to you",
    body: `${partyName} — ${when}${more}. Tap to accept or decline.`,
    url: "/caddie",
    tag: `booking-${bookingId}`,
    loopId: first.id,
    sms: "offers",
    reply: true,
  });

  return { caddies: reached.size, notified: push.sent + push.texted };
}

export async function setLoopStatus(
  loopId: string,
  status: "Completed" | "Cancelled" | "Unassigned",
): Promise<Result> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");

    // Cancelling is signed; restoring clears the signature rather than leaving
    // a stale one behind claiming someone cancelled a live loop.
    const audit =
      status === "Cancelled"
        ? { cancelled_at: new Date().toISOString(), cancelled_by: await currentEmail() }
        : { cancelled_at: null, cancelled_by: null };

    const { error } = await supa
      .from("loops")
      .update({ status, ...audit })
      .eq("id", loopId);
    if (error) throw error;
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not change the loop status.");
  }
}

export async function deleteLoop(loopId: string): Promise<Result> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");
    const { error } = await supa.from("loops").delete().eq("id", loopId);
    if (error) throw error;
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not delete the loop.");
  }
}

export async function setOpenBoard(
  loopId: string,
  on: boolean,
): Promise<Result> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");
    // Posting starts the job's release from scratch: it is posted now, not
    // yet open, and next-up has not been offered it. Taking it down leaves
    // those alone — it is simply off the board.
    const update = on
      ? {
          open_board: true,
          board_posted_at: new Date().toISOString(),
          board_announced_at: null,
          priority_offered_at: null,
        }
      : { open_board: false };
    const { error } = await supa.from("loops").update(update).eq("id", loopId);
    if (error) throw error;

    // Run the release rules now rather than waiting for the next sweep, so a
    // job with every rule off opens the moment it is posted.
    if (on) await processBoard([loopId]);

    revalidatePath(BOARD_PATH);
    revalidatePath("/caddie");
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not update the job board.");
  }
}

// ---------------------------------------------------------------------------
// Whole-day operations
// ---------------------------------------------------------------------------

/**
 * Call the day off — weather, usually.
 *
 * Rain does not cancel one loop, it cancels the sheet, and doing that a row at
 * a time while the phone rings is not a workflow. Completed loops are left
 * alone: they already happened. Pending offers are withdrawn in the same pass
 * so nobody accepts a loop that is no longer on.
 */
export async function cancelDay(day: string): Promise<Result<number>> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");
    const { courseTimezone } = await getSettings();
    const { from, to } = dayRange(day, courseTimezone);

    const { data: affected, error: readErr } = await supa
      .from("loops")
      .select("id")
      .gte("tee_time", from)
      .lt("tee_time", to)
      .not("status", "in", '("Completed","Cancelled")');
    if (readErr) throw readErr;

    const ids = (affected ?? []).map((r) => String(r.id));
    if (ids.length === 0) return { ok: true, value: 0 };

    // Offers first: a caddie accepting between these two statements would be
    // accepting a loop that is about to be cancelled anyway, and this way the
    // board never shows a pending offer against a cancelled loop.
    const { error: offerErr } = await supa
      .from("assignments")
      .update({
        confirmation_status: "Withdrawn",
        responded_at: new Date().toISOString(),
        response_channel: "admin",
      })
      .in("loop_id", ids)
      .eq("confirmation_status", "Pending");
    if (offerErr) throw offerErr;

    const { error } = await supa
      .from("loops")
      .update({
        status: "Cancelled",
        open_board: false,
        cancelled_at: new Date().toISOString(),
        cancelled_by: await currentEmail(),
      })
      .in("id", ids);
    if (error) throw error;

    revalidatePath(BOARD_PATH);
    return { ok: true, value: ids.length };
  } catch (e) {
    return fail(e, "Could not cancel the day.");
  }
}

/**
 * Copy one day's loops onto another date.
 *
 * Most Saturdays look like the last Saturday, and retyping the sheet is the
 * kind of chore that stops people using the tool at all. Copies the jobs only —
 * never the caddies — because who worked last Saturday is a fact about last
 * Saturday, not a booking for the next one.
 */
export async function duplicateDay(
  fromDay: string,
  toDay: string,
): Promise<Result<number>> {
  try {
    await assertCaddieStaff();
    if (fromDay === toDay) {
      return { ok: false, error: "Pick a different date to copy to." };
    }

    const supa = createAdminClient("caddie");
    const { courseTimezone } = await getSettings();
    const { from, to } = dayRange(fromDay, courseTimezone);

    const { data: rows, error: readErr } = await supa
      .from("loops")
      .select("*")
      .gte("tee_time", from)
      .lt("tee_time", to)
      .neq("status", "Cancelled")
      .order("tee_time", { ascending: true });
    if (readErr) throw readErr;

    const source = (rows ?? []).map(rowToLoop);
    if (source.length === 0) {
      return { ok: false, error: "That day has no loops to copy." };
    }

    const by = await currentEmail();
    const offsetDays = daysBetween(fromDay, toDay);

    const copies = source.map((l) => ({
      // Shift by whole days so the tee time lands at the same wall clock even
      // across a daylight-saving boundary.
      tee_time: shiftInstantByDays(l.teeTime, offsetDays, courseTimezone),
      player_name: l.playerName,
      loop_type: l.loopType,
      caddies_required: l.caddiesRequired,
      holes: l.holes,
      notes: l.notes,
      booking_id: l.bookingId,
      created_by: by,
    }));

    const { error } = await supa.from("loops").insert(copies);
    if (error) throw error;

    revalidatePath(BOARD_PATH);
    return { ok: true, value: copies.length };
  } catch (e) {
    return fail(e, "Could not copy the day.");
  }
}

function daysBetween(a: string, b: string): number {
  const ms =
    new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime();
  return Math.round(ms / 86_400_000);
}

/**
 * Move an instant forward N calendar days, keeping the course-local wall clock.
 *
 * Adding N*24h would drift by an hour across a daylight-saving change and put
 * a 7:40 tee time out at 6:40 or 8:40.
 */
function shiftInstantByDays(iso: string, days: number, tz: string): string {
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (t: string) => local.find((p) => p.type === t)?.value ?? "00";

  const day = `${get("year")}-${get("month")}-${get("day")}`;
  const time = `${get("hour") === "24" ? "00" : get("hour")}:${get("minute")}`;
  const shifted = new Date(`${day}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);

  return (
    localToInstant(shifted.toISOString().slice(0, 10), time, tz) ??
    new Date(iso).toISOString()
  );
}

// ---------------------------------------------------------------------------
// Offers
// ---------------------------------------------------------------------------

export interface OfferOutcome {
  offered: number;
  skipped: { caddieId: string; reason: string }[];
  /** Devices actually reached. Offered but not notified means no alerts on. */
  notified: number;
}

/**
 * Offer a loop to one or more caddies.
 *
 * One caddie is a direct offer; several is a broadcast — "first to respond gets
 * the loop". Either way this only creates the Pending rows. Nothing is sent
 * yet: the notification layer is not wired, so the shop still has to ring the
 * caddie. Wiring it is a change here and nowhere else.
 */
export async function offerLoop(
  loopId: string,
  caddieIds: string[],
): Promise<Result<OfferOutcome>> {
  try {
    await assertCaddieStaff();
    if (caddieIds.length === 0) {
      return { ok: false, error: "Pick at least one caddie." };
    }

    const supa = createAdminClient("caddie");
    const settings = await getSettings();
    const by = await currentEmail();

    const { data: loopRow, error: loopErr } = await supa
      .from("loops")
      .select("tee_time, status")
      .eq("id", loopId)
      .maybeSingle();
    if (loopErr) throw loopErr;
    if (!loopRow) return { ok: false, error: "That loop no longer exists." };
    if (new Date(String(loopRow.tee_time)).getTime() < Date.now()) {
      return { ok: false, error: "That loop has already teed off." };
    }

    const broadcast = caddieIds.length > 1;
    const minutes = broadcast
      ? settings.broadcastExpiryMinutes
      : settings.offerExpiryMinutes;
    const expires = new Date(Date.now() + minutes * 60_000).toISOString();

    // Inserted one at a time on purpose. The row triggers reject an individual
    // caddie (suspended, double-booked), and a batch insert would throw the
    // whole set away with them. The shop should keep the ones that worked.
    let offered = 0;
    const skipped: { caddieId: string; reason: string }[] = [];

    for (const caddieId of caddieIds) {
      const { error } = await supa.from("assignments").insert({
        loop_id: loopId,
        caddie_id: caddieId,
        offered_by: by,
        offer_kind: broadcast ? "broadcast" : "direct",
        offer_expires_at: expires,
      });
      if (error) {
        skipped.push({
          caddieId,
          reason:
            error.code === "23505" ? "already offered this loop" : error.message,
        });
      } else {
        offered += 1;
      }
    }

    // Tell the people we just offered it to.
    //
    // This used to do nothing at all: the offer rows appeared on the board and
    // the caddies were never told, so a targeted offer only worked if someone
    // happened to open the portal. Only "Call all" ever notified anybody.
    let notified = 0;
    if (offered > 0) {
      const offeredIds = caddieIds.filter(
        (id) => !skipped.some((s) => s.caddieId === id),
      );
      const push = await notifyCaddies(
        offeredIds,
        await offerAlert(loopId, broadcast),
      );
      notified = push.sent + push.texted;
    }

    revalidatePath(BOARD_PATH);
    revalidatePath("/caddie");
    return { ok: true, value: { offered, skipped, notified } };
  } catch (e) {
    return fail(e, "Could not send the offer.");
  }
}

/**
 * Offer a loop to whole tiers at once.
 *
 * What the seniority ladder is actually for. Offering to the top tier and
 * widening only if nobody bites is how a caddie programme stays fair without
 * the shop having to remember who is owed a loop — and unlike a job-board
 * post, nobody outside those tiers can take it.
 */
export async function offerToTiers(
  loopId: string,
  tierIds: string[],
): Promise<Result<OfferOutcome>> {
  try {
    await assertCaddieStaff();
    if (tierIds.length === 0) {
      return { ok: false, error: "Pick at least one tier." };
    }

    const supa = createAdminClient("caddie");
    const { data, error } = await supa
      .from("caddies")
      .select("id")
      .eq("status", "Active")
      .in("tier_id", tierIds);
    if (error) throw error;

    const ids = (data ?? []).map((r) => String(r.id));
    if (ids.length === 0) {
      return { ok: false, error: "No active caddies are in those tiers." };
    }

    return await offerLoop(loopId, ids);
  } catch (e) {
    return fail(e, "Could not offer to those tiers.");
  }
}

/** The wording a caddie sees when they are offered a loop directly. */
async function offerAlert(loopId: string, broadcast: boolean) {
  const supa = createAdminClient("caddie");
  const settings = await getSettings();

  const { data } = await supa
    .from("loops")
    .select("*")
    .eq("id", loopId)
    .maybeSingle();

  const loop = data ? rowToLoop(data) : null;
  const when = loop
    ? new Intl.DateTimeFormat("en-US", {
        timeZone: settings.courseTimezone,
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(loop.teeTime))
    : "";
  const rate = loop ? rateFor(settings.rates, loop.loopType) : null;

  return {
    title: broadcast
      ? "Loop offered — first to answer"
      : "You've been offered a loop",
    body: loop
      ? `${when} · ${loop.loopType}` +
        (rate ? ` · $${Math.round(rate / 100)}` : "") +
        `\n${loop.playerName}. Tap to accept or decline.`
      : "Tap to accept or decline.",
    url: "/caddie",
    tag: `offer-${loopId}`,
    loopId,
    sms: "offers" as const,
    reply: true,
  };
}

/**
 * Push an offer again at whoever has not answered yet.
 *
 * The shop's alternative is ringing them, which is the thing this app exists
 * to stop. Only caddies still sitting on Pending are nudged — anyone who has
 * already said no is left alone, because re-asking a decline is how a tool
 * turns into a nuisance.
 */
export async function nudgePending(loopId: string): Promise<Result<number>> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");

    const { data: loopRow, error: loopErr } = await supa
      .from("loops")
      .select("tee_time, status")
      .eq("id", loopId)
      .maybeSingle();
    if (loopErr) throw loopErr;
    if (!loopRow) return { ok: false, error: "That loop no longer exists." };
    if (new Date(String(loopRow.tee_time)).getTime() < Date.now()) {
      return { ok: false, error: "That loop has already teed off." };
    }

    const { data, error } = await supa
      .from("assignments")
      .select("caddie_id")
      .eq("loop_id", loopId)
      .eq("confirmation_status", "Pending");
    if (error) throw error;

    const ids = (data ?? []).map((r) => String(r.caddie_id));
    if (ids.length === 0) {
      return { ok: false, error: "Nobody is still deciding on this loop." };
    }

    const alert = await offerAlert(loopId, false);
    const push = await notifyCaddies(ids, {
      ...alert,
      title: "Still waiting on you",
      // A distinct tag so the nudge lands as a new notification rather than
      // silently replacing the original offer the caddie has not opened.
      tag: `nudge-${loopId}-${Date.now()}`,
    });

    revalidatePath(BOARD_PATH);
    return { ok: true, value: push.sent + push.texted };
  } catch (e) {
    return fail(e, "Could not send the nudge.");
  }
}

/** Pull an offer back before the caddie answers. */
export async function withdrawOffer(assignmentId: string): Promise<Result> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");
    const { error } = await supa
      .from("assignments")
      .update({
        confirmation_status: "Withdrawn",
        responded_at: new Date().toISOString(),
        response_channel: "admin",
      })
      .eq("id", assignmentId)
      .eq("confirmation_status", "Pending");
    if (error) throw error;
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not withdraw the offer.");
  }
}

const JOBS_PATH = "/admin/caddie/jobs";

/**
 * A caddie hands back a loop they accepted — from their own portal.
 *
 * Recorded as Dropped rather than quietly deleted: the loop reopens for
 * someone else (refresh_loop_status only counts Accepted), and the caddie
 * master can see who hands work back, and how late. That record is the whole
 * point; a drop that left no trace would reward exactly the habit of taking
 * every loop and letting go of the ones that did not suit.
 */
export async function dropMyLoop(assignmentId: string): Promise<Result> {
  try {
    const caddie = await getCaddieSession();
    if (!caddie) {
      return { ok: false, error: "You are signed out. Ask the shop for a new link." };
    }
    const res = await recordDrop(assignmentId, {
      caddieId: caddie.id,
      channel: "web",
      markedBy: null,
    });
    // Tell the shop — after the caddie has their answer, so a slow mail
    // server never keeps them waiting. The shop recording a drop itself
    // (markDropped) already knows, so only the caddie's own drop alerts.
    if (res.ok) after(() => alertShopOfDrop(assignmentId));
    return res;
  } catch (e) {
    return fail(e, "Could not give the loop back.");
  }
}

/**
 * The shop records a drop for a caddie who phoned in.
 *
 * Carries the staff member's name, so a mark against a caddie's record always
 * says who put it there.
 */
export async function markDropped(assignmentId: string): Promise<Result> {
  try {
    const staff = await assertCaddieStaff();
    return await recordDrop(assignmentId, {
      caddieId: null,
      channel: "admin",
      markedBy: staff.email,
    });
  } catch (e) {
    return fail(e, "Could not record the drop.");
  }
}

async function recordDrop(
  assignmentId: string,
  opts: { caddieId: string | null; channel: "web" | "admin"; markedBy: string | null },
): Promise<Result> {
  const supa = createAdminClient("caddie");

  let q = supa
    .from("assignments")
    .select("id, confirmation_status, loops!inner(tee_time, status)")
    .eq("id", assignmentId);
  // A caddie may only give back their own loop; the shop may record any.
  if (opts.caddieId) q = q.eq("caddie_id", opts.caddieId);

  const { data: row, error } = await q.maybeSingle();
  if (error) throw error;
  if (!row) {
    return {
      ok: false,
      error: opts.caddieId ? "That loop is not yours." : "That assignment no longer exists.",
    };
  }
  if (row.confirmation_status !== "Accepted") {
    return { ok: false, error: "Only a loop that has been accepted can be handed back." };
  }

  const loop = row.loops as unknown as { tee_time: string; status: string };
  if (loop.status === "Cancelled" || loop.status === "Completed") {
    return { ok: false, error: "That loop is no longer on." };
  }
  // After the tee time it is not a drop, it is a no-show — a different thing,
  // and not one a caddie gets to record against himself.
  if (new Date(loop.tee_time).getTime() <= Date.now()) {
    return { ok: false, error: "That loop has already teed off." };
  }

  const now = new Date().toISOString();
  // Conditional on still being Accepted, so a double tap or two people acting
  // at once records one drop, not two.
  const { data: updated, error: upErr } = await supa
    .from("assignments")
    .update({
      confirmation_status: "Dropped",
      dropped_at: now,
      responded_at: now,
      response_channel: opts.channel,
      marked_by: opts.markedBy,
    })
    .eq("id", assignmentId)
    .eq("confirmation_status", "Accepted")
    .select("id")
    .maybeSingle();
  if (upErr) throw upErr;
  if (!updated) {
    return { ok: false, error: "That loop changed while you were looking. Refresh and try again." };
  }

  revalidatePath("/caddie");
  revalidatePath(BOARD_PATH);
  revalidatePath(JOBS_PATH);
  return { ok: true, value: undefined };
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export interface SettingsInput {
  dropLateHours: number;
  dropSameDayHours: number;
  offerExpiryMinutes: number;
  broadcastExpiryMinutes: number;
  overlapGuardHours: number;
  reminderHoursBefore: number;
  completeAfterHours: number;
  claimLimit: number;
  /** Comma- or line-separated. */
  dropAlertEmails: string;
  inviteDays: number;
  sessionDays: number;
  availabilityMonths: number;
  release: JobRelease;
  fairShareEnabled: boolean;
  smsEnabled: boolean;
  sms: SmsChannels;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Save the Caddie Program's rules. Caddie Program admins only — the counter
 * dispatches under these rules and does not get to change them, and the page
 * hiding its tab is not a permission.
 *
 * Every number is held to a sensible range rather than trusted: a zero-minute
 * offer window, or a same-day line longer than the "late" one, would quietly
 * break the thing it controls.
 */
export async function saveCaddieSettings(input: SettingsInput): Promise<Result> {
  try {
    const staff = await assertCaddieStaff();
    if (!staff.isGlobalAdmin) {
      return { ok: false, error: "Only Caddie Program admins can change settings." };
    }

    const whole = (v: number, lo: number, hi: number) =>
      Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));

    const sameDay = whole(input.dropSameDayHours, 1, 48);
    const late = whole(input.dropLateHours, 1, 336);
    if (late < sameDay) {
      return {
        ok: false,
        error: "The “late” line has to be at least as long as the “same day” one.",
      };
    }

    const emails = input.dropAlertEmails
      .split(/[\s,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const bad = emails.find((e) => !EMAIL.test(e));
    if (bad) return { ok: false, error: `“${bad}” doesn't look like an email address.` };

    const r = input.release;
    if (!/^\d{2}:\d{2}$/.test(r.time)) {
      return { ok: false, error: "Pick a release time." };
    }

    const supa = createAdminClient("caddie");
    const { data: row, error: readErr } = await supa
      .from("settings")
      .select("data")
      .eq("id", 1)
      .maybeSingle();
    if (readErr) throw readErr;
    const current = (row?.data ?? {}) as Record<string, unknown>;

    const next = {
      ...current,
      drop_late_hours: late,
      drop_same_day_hours: sameDay,
      offer_expiry_minutes: whole(input.offerExpiryMinutes, 5, 1440),
      broadcast_expiry_minutes: whole(input.broadcastExpiryMinutes, 5, 1440),
      overlap_guard_hours: whole(input.overlapGuardHours, 1, 12),
      reminder_hours_before: whole(input.reminderHoursBefore, 1, 72),
      complete_after_hours: whole(input.completeAfterHours, 1, 48),
      claim_limit: whole(input.claimLimit, 0, 20),
      drop_alert_emails: [...new Set(emails)].slice(0, 10),
      invite_minutes: whole(input.inviteDays, 1, 60) * 1440,
      session_days: whole(input.sessionDays, 7, 365),
      availability_months: whole(input.availabilityMonths, 1, 12),
      fair_share_enabled: input.fairShareEnabled === true,
      sms_enabled: input.smsEnabled === true,
      sms: {
        offers: input.sms?.offers === true,
        reminders: input.sms?.reminders === true,
        board: input.sms?.board === true,
      },
      release: {
        enabled: r.enabled === true,
        daysBefore: whole(r.daysBefore, 0, 14),
        time: r.time,
        horizonDays: whole(r.horizonDays, 0, 365),
        priorityEnabled: r.priorityEnabled === true,
        priorityMinLeadHours: whole(r.priorityMinLeadHours, 1, 336),
        priorityMinutes: whole(r.priorityMinutes, 5, 240),
      },
    };

    const { error } = await supa.from("settings").update({ data: next }).eq("id", 1);
    if (error) throw error;

    revalidatePath("/admin/caddie", "layout");
    revalidatePath("/caddie");
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not save the settings.");
  }
}

/**
 * Answer on a caddie's behalf — they rang the shop instead of tapping.
 *
 * Goes through the same locking function the caddie's own tap uses, so a phone
 * call racing an SMS reply cannot double-fill a loop.
 */
export async function respondForCaddie(
  assignmentId: string,
  accept: boolean,
): Promise<Result<string>> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");
    const { data, error } = await supa.rpc("respond_to_offer", {
      p_assignment_id: assignmentId,
      p_accept: accept,
      p_channel: "admin",
    });
    if (error) throw error;

    const res = (data ?? {}) as {
      ok?: boolean;
      reason?: string;
      result?: string;
    };
    revalidatePath(BOARD_PATH);

    if (!res.ok) return { ok: false, error: explainRefusal(res.reason) };
    return { ok: true, value: String(res.result) };
  } catch (e) {
    return fail(e, "Could not record the response.");
  }
}

/**
 * The caddie answering their own offer from the portal.
 *
 * Ownership is checked here against the cookie session — the assignment id is
 * in the page, so without this a caddie could accept someone else's loop by
 * replaying an id. Same locking function as every other path.
 */
export async function respondToMyOffer(
  assignmentId: string,
  accept: boolean,
): Promise<Result<string>> {
  try {
    const caddie = await getCaddieSession();
    if (!caddie) {
      return { ok: false, error: "You are signed out. Ask the shop for a new link." };
    }

    const supa = createAdminClient("caddie");
    const { data: owned, error: readErr } = await supa
      .from("assignments")
      .select("id")
      .eq("id", assignmentId)
      .eq("caddie_id", caddie.id)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!owned) return { ok: false, error: "That offer is not yours." };

    const { data, error } = await supa.rpc("respond_to_offer", {
      p_assignment_id: assignmentId,
      p_accept: accept,
      p_channel: "web",
    });
    if (error) throw error;

    const res = (data ?? {}) as {
      ok?: boolean;
      reason?: string;
      result?: string;
    };
    revalidatePath("/caddie");
    revalidatePath(BOARD_PATH);

    if (!res.ok) return { ok: false, error: explainRefusal(res.reason) };
    return { ok: true, value: String(res.result) };
  } catch (e) {
    return fail(e, "Could not record your answer.");
  }
}

/**
 * A caddie taking a loop straight off the open job board.
 *
 * No offer exists here, so this inserts the assignment already Accepted and
 * leans on the guard trigger, which locks the loop row before checking
 * capacity, the overlap window and the caddie's status. Two caddies tapping
 * Claim at the same instant therefore serialise: one gets the loop, the other
 * gets told it went.
 */
export async function claimOpenLoop(loopId: string): Promise<Result> {
  try {
    const caddie = await getCaddieSession();
    if (!caddie) {
      return {
        ok: false,
        error: "You are signed out. Ask the shop for a new link.",
      };
    }

    const supa = createAdminClient("caddie");

    // Only loops the shop actually posted can be claimed this way; without
    // this check the loop id alone would be enough to jump onto any job.
    const { data: loop, error: loopErr } = await supa
      .from("loops")
      .select("id, open_board, status, board_announced_at")
      .eq("id", loopId)
      .maybeSingle();
    if (loopErr) throw loopErr;
    if (!loop || !loop.open_board) {
      return { ok: false, error: "That loop is no longer on the job board." };
    }
    // The same rule the board shows: a job not yet released, beyond the
    // horizon, or held for next-up cannot be claimed by knowing its id.
    if (!loop.board_announced_at) {
      return { ok: false, error: "That loop isn't open yet." };
    }

    // The claim limit, when the shop has set one. Only self-service claims
    // off the board count against it: an offer the shop sends is the shop's
    // own choice, and capping it would stop the shop giving work to the
    // caddie it wants.
    const { claimLimit } = await getSettings();
    if (claimLimit > 0) {
      const { data: held, error: heldErr } = await supa
        .from("assignments")
        .select("id, loops!inner(tee_time, status)")
        .eq("caddie_id", caddie.id)
        .eq("confirmation_status", "Accepted")
        .gte("loops.tee_time", new Date().toISOString())
        .neq("loops.status", "Cancelled");
      if (heldErr) throw heldErr;
      const n = held?.length ?? 0;
      if (n >= claimLimit) {
        return {
          ok: false,
          error: `You're already holding ${n} upcoming ${n === 1 ? "loop" : "loops"} — the most anyone can take from the board at once. Once one is played or handed back you can claim another.`,
        };
      }
    }

    const { error } = await supa.from("assignments").insert({
      loop_id: loopId,
      caddie_id: caddie.id,
      offer_kind: "broadcast",
      confirmation_status: "Accepted",
      responded_at: new Date().toISOString(),
      response_channel: "web",
    });

    if (error) {
      const msg = error.message ?? "";
      if (msg.includes("already filled")) {
        return { ok: false, error: "Another caddie took that one first." };
      }
      if (msg.includes("within")) {
        return {
          ok: false,
          error: "You already have a loop too close to that tee time.",
        };
      }
      if (error.code === "23505") {
        return { ok: false, error: "You are already on that loop." };
      }
      throw error;
    }

    revalidatePath("/caddie");
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not claim that loop.");
  }
}

// ---------------------------------------------------------------------------
// Job alerts
// ---------------------------------------------------------------------------

/** Register this device for job alerts. */
export async function subscribeToPush(keys: {
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<Result> {
  try {
    const caddie = await getCaddieSession();
    if (!caddie) {
      return { ok: false, error: "You are signed out." };
    }
    if (!isPushSubscription(keys)) {
      return { ok: false, error: "This phone didn't give a usable alert subscription." };
    }
    const ua = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
    await savePushSubscription(caddie.id, keys, ua);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not turn on job alerts.");
  }
}

export async function unsubscribeFromPush(endpoint: string): Promise<Result> {
  try {
    const caddie = await getCaddieSession();
    if (!caddie) {
      return { ok: false, error: "You are signed out." };
    }
    await removePushSubscription(endpoint, caddie.id);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not turn off job alerts.");
  }
}

/**
 * Post a loop to every active caddie at once.
 *
 * This is the job the app exists to do. A member rings wanting a caddie on
 * Saturday; instead of texting the roster one at a time, the shop presses this
 * and every phone buzzes. First to claim takes it.
 */
export async function callAllCaddies(loopId: string): Promise<Result<number>> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");
    const settings = await getSettings();

    const { data: row, error } = await supa
      .from("loops")
      .select("*")
      .eq("id", loopId)
      .maybeSingle();
    if (error) throw error;
    if (!row) return { ok: false, error: "That loop no longer exists." };

    const loop = rowToLoop(row);
    if (loop.status === "Cancelled") {
      return { ok: false, error: "That loop is cancelled." };
    }
    // The board hides the button on past loops, but the action is the thing
    // that must refuse: a stale tab from this morning would otherwise buzz
    // every caddie about a round that has already been played.
    if (new Date(loop.teeTime).getTime() < Date.now()) {
      return { ok: false, error: "That loop has already teed off." };
    }

    // Posting to the board is what makes it claimable; the alert only tells
    // people to go and look.
    const { error: postErr } = await supa
      .from("loops")
      // Call all overrides the release rules on purpose: the shop is telling
      // everyone now, so the job opens now, whatever the release time says.
      .update({
        open_board: true,
        board_posted_at: new Date().toISOString(),
        board_announced_at: new Date().toISOString(),
      })
      .eq("id", loopId);
    if (postErr) throw postErr;

    const when = new Intl.DateTimeFormat("en-US", {
      timeZone: settings.courseTimezone,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(loop.teeTime));

    const rate = rateFor(settings.rates, loop.loopType);

    // Caddies already on this loop do not need telling about it.
    const { data: already } = await supa
      .from("assignments")
      .select("caddie_id")
      .eq("loop_id", loopId)
      .in("confirmation_status", ["Pending", "Accepted"]);

    const result = await notifyActiveCaddies(
      {
        title: "Loop available",
        body:
          `${when} · ${loop.loopType}` +
          (rate ? ` · $${Math.round(rate / 100)}` : "") +
          `\n${loop.playerName}. First to claim gets it.`,
        url: "/caddie",
        tag: `loop-${loopId}`,
        loopId,
      },
      {
        excludeCaddieIds: (already ?? []).map((r) => String(r.caddie_id)),
      },
    );

    revalidatePath(BOARD_PATH);
    revalidatePath("/caddie");
    return { ok: true, value: result.sent + result.texted };
  } catch (e) {
    return fail(e, "Could not send the caddie call.");
  }
}

/**
 * What the caddie can say about a day. "Off" is a deliberate no, which is not
 * the same as saying nothing — the dispatch board shows the difference.
 */
export type AvailabilityChoice = "AM" | "PM" | "All Day" | "Off" | "Clear";

/**
 * Record one day of availability for the signed-in caddie.
 *
 * Exactly one row per caddie per day: the old rows for that date are cleared
 * first, so switching from AM to All Day cannot leave a stale AM row behind to
 * be found by the dispatch query.
 *
 * The caddie comes from the cookie, never from an argument — otherwise anyone
 * could post availability for anyone.
 */
export async function setAvailability(
  date: string,
  choice: AvailabilityChoice,
): Promise<Result> {
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return { ok: false, error: "That is not a real date." };
    }

    const caddie = await getCaddieSession();
    if (!caddie) {
      return {
        ok: false,
        error: "You are signed out. Ask the shop for a new link.",
      };
    }

    const supa = createAdminClient("caddie");
    const { error: clearErr } = await supa
      .from("availability")
      .delete()
      .eq("caddie_id", caddie.id)
      .eq("date", date);
    if (clearErr) throw clearErr;

    if (choice !== "Clear") {
      const { error } = await supa.from("availability").insert({
        caddie_id: caddie.id,
        date,
        time_slot: choice === "Off" ? "All Day" : choice,
        status: choice === "Off" ? "Unavailable" : "Available",
      });
      if (error) throw error;
    }

    revalidatePath("/caddie/availability");
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not save that day.");
  }
}

/**
 * Set the caddie's standing pattern for one weekday.
 *
 * "I work Saturdays" said once, rather than ticked forty times. Passing null
 * clears the weekday back to unknown, which the shop reads differently from a
 * standing Off.
 */
export async function setUsualDay(
  weekday: number,
  slot: DefaultSlot | null,
): Promise<Result> {
  try {
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
      return { ok: false, error: "That is not a day of the week." };
    }
    const caddie = await getCaddieSession();
    if (!caddie) return { ok: false, error: "You are signed out." };

    const supa = createAdminClient("caddie");

    if (slot === null) {
      const { error } = await supa
        .from("availability_defaults")
        .delete()
        .eq("caddie_id", caddie.id)
        .eq("weekday", weekday);
      if (error) throw error;
    } else {
      const { error } = await supa.from("availability_defaults").upsert(
        {
          caddie_id: caddie.id,
          weekday,
          slot,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "caddie_id,weekday" },
      );
      if (error) throw error;
    }

    revalidatePath("/caddie/availability");
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not save your usual week.");
  }
}

/**
 * Book a stretch of days off — a holiday, a trip, surgery.
 *
 * One entry instead of a fortnight of taps, and it outranks everything else,
 * so a caddie who is away does not get offered loops because their usual week
 * says Saturdays.
 */
export async function addAwayPeriod(input: {
  startsOn: string;
  endsOn: string;
  reason: string;
}): Promise<Result> {
  try {
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    if (!iso.test(input.startsOn) || !iso.test(input.endsOn)) {
      return { ok: false, error: "Pick a start and end date." };
    }
    if (input.endsOn < input.startsOn) {
      return { ok: false, error: "The end date is before the start date." };
    }

    const caddie = await getCaddieSession();
    if (!caddie) return { ok: false, error: "You are signed out." };

    const supa = createAdminClient("caddie");
    const { error } = await supa.from("away_periods").insert({
      caddie_id: caddie.id,
      starts_on: input.startsOn,
      ends_on: input.endsOn,
      reason: input.reason.trim(),
    });
    if (error) throw error;

    revalidatePath("/caddie/availability");
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not save that time away.");
  }
}

export async function removeAwayPeriod(id: string): Promise<Result> {
  try {
    const caddie = await getCaddieSession();
    if (!caddie) return { ok: false, error: "You are signed out." };

    const supa = createAdminClient("caddie");
    // Scoped to the session's own caddie: the id comes from the page, so
    // without this anyone could delete someone else's time off.
    const { error } = await supa
      .from("away_periods")
      .delete()
      .eq("id", id)
      .eq("caddie_id", caddie.id);
    if (error) throw error;

    revalidatePath("/caddie/availability");
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not remove that time away.");
  }
}

/** Sign the caddie out on this device, from the portal. */
export async function caddieSignOut(): Promise<Result> {
  try {
    await signOutCaddie();
    revalidatePath("/caddie");
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not sign out.");
  }
}

function explainRefusal(reason: string | undefined): string {
  switch (reason) {
    case "already_filled":
      return "Another caddie took this loop first.";
    case "already_responded":
      return "That offer has already been answered.";
    case "expired":
      return "That offer had already expired.";
    case "not_found":
      return "That offer no longer exists.";
    default:
      return "The offer could not be accepted.";
  }
}

// ---------------------------------------------------------------------------
// Tiers
// ---------------------------------------------------------------------------

const TIERS_PATH = "/admin/caddie/tiers";

export interface TierInput {
  id?: string;
  name: string;
  description: string;
}

/**
 * Create or rename a tier.
 *
 * New tiers land at the bottom of the ladder; order is changed with the arrows
 * on the tiers page rather than by typing a number, because the only thing that
 * matters is which tier is above which.
 */
export async function saveTier(input: TierInput): Promise<Result> {
  try {
    await assertCaddieStaff();
    const name = input.name.trim();
    if (!name) return { ok: false, error: "A tier needs a name." };

    const supa = createAdminClient("caddie");

    if (input.id) {
      const { error } = await supa
        .from("tiers")
        .update({ name, description: input.description.trim() })
        .eq("id", input.id);
      if (error) {
        if (error.code === "23505") {
          return { ok: false, error: `There is already a tier called ${name}.` };
        }
        throw error;
      }
    } else {
      const { data: last } = await supa
        .from("tiers")
        .select("sort_order")
        .order("sort_order", { ascending: false })
        .limit(1)
        .maybeSingle();

      const { error } = await supa.from("tiers").insert({
        name,
        description: input.description.trim(),
        sort_order: Number(last?.sort_order ?? 0) + 10,
      });
      if (error) {
        if (error.code === "23505") {
          return { ok: false, error: `There is already a tier called ${name}.` };
        }
        throw error;
      }
    }

    revalidatePath(TIERS_PATH);
    revalidatePath(ROSTER_PATH);
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not save the tier.");
  }
}

/**
 * Move a tier one place up or down the ladder.
 *
 * Swaps sort_order with its neighbour rather than renumbering the table, so
 * the operation touches two rows however long the list gets.
 */
export async function moveTier(
  tierId: string,
  direction: "up" | "down",
): Promise<Result> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");

    const { data: rows, error: readErr } = await supa
      .from("tiers")
      .select("id, sort_order")
      .order("sort_order", { ascending: true });
    if (readErr) throw readErr;

    const list = rows ?? [];
    const i = list.findIndex((t) => String(t.id) === tierId);
    if (i === -1) return { ok: false, error: "That tier no longer exists." };

    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return { ok: true, value: undefined };

    const a = list[i];
    const b = list[j];
    const { error } = await supa.from("tiers").upsert([
      { id: a.id, sort_order: b.sort_order },
      { id: b.id, sort_order: a.sort_order },
    ]);
    if (error) throw error;

    revalidatePath(TIERS_PATH);
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not reorder the tiers.");
  }
}

/**
 * Delete a tier.
 *
 * Refused while caddies are still in it: the FK would quietly null their tier
 * and drop them to the bottom of every dispatch list without anyone noticing.
 * Move them first.
 */
export async function deleteTier(tierId: string): Promise<Result> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");

    const { count, error: countErr } = await supa
      .from("caddies")
      .select("*", { count: "exact", head: true })
      .eq("tier_id", tierId);
    if (countErr) throw countErr;

    if ((count ?? 0) > 0) {
      return {
        ok: false,
        error: `${count} ${
          count === 1 ? "caddie is" : "caddies are"
        } still in this tier. Move them to another tier first.`,
      };
    }

    const { error } = await supa.from("tiers").delete().eq("id", tierId);
    if (error) throw error;

    revalidatePath(TIERS_PATH);
    revalidatePath(ROSTER_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not delete the tier.");
  }
}

/**
 * Save the tier escalation rules.
 *
 * Clamped rather than trusted: a zero-minute window would widen a loop to the
 * whole roster on the first sweep, which is the opposite of a seniority ladder.
 */
export async function saveWaterfall(input: Waterfall): Promise<Result> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");

    const clean = {
      enabled: Boolean(input.enabled),
      urgentWithinHours: clamp(input.urgentWithinHours, 1, 72),
      urgentMinutes: clamp(input.urgentMinutes, 1, 600),
      soonWithinHours: clamp(input.soonWithinHours, 1, 336),
      soonMinutes: clamp(input.soonMinutes, 1, 1440),
      laterMinutes: clamp(input.laterMinutes, 1, 4320),
    };

    const { data, error: readErr } = await supa
      .from("settings")
      .select("data")
      .eq("id", 1)
      .maybeSingle();
    if (readErr) throw readErr;

    const next = { ...((data?.data ?? {}) as object), waterfall: clean };
    const { error } = await supa
      .from("settings")
      .update({ data: next, updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (error) throw error;

    revalidatePath(TIERS_PATH);
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not save the escalation rules.");
  }
}

// ---------------------------------------------------------------------------
// The caddie's own preferences
// ---------------------------------------------------------------------------

/** A caddie saying what kind of work they would rather not be offered. */
export async function saveMyPreferences(prefs: JobPrefs): Promise<Result> {
  try {
    const caddie = await getCaddieSession();
    if (!caddie) return { ok: false, error: "You are signed out. Ask the shop for a new link." };

    const supa = createAdminClient("caddie");
    const { error } = await supa
      .from("caddies")
      .update({ job_prefs: cleanPrefs(prefs) })
      .eq("id", caddie.id);
    if (error) throw error;

    revalidatePath("/caddie", "layout");
    revalidatePath(ROSTER_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not save your preferences.");
  }
}

/**
 * A caddie switching texts on or off, from their own phone.
 *
 * On records the number, the moment and the exact words they agreed to, and
 * sends the confirmation text the carriers expect after an opt-in. Off takes
 * effect at once. The shop has no way to switch texts on for someone.
 */
const OPT_IN_COOLDOWN_MS = 5 * 60 * 1000;

export async function setMyTexts(input: {
  on: boolean;
  phone: string;
  agreed: boolean;
}): Promise<Result<{ confirmed: boolean }>> {
  try {
    const caddie = await getCaddieSession();
    if (!caddie) return { ok: false, error: "You are signed out. Ask the shop for a new link." };
    const supa = createAdminClient("caddie");

    if (!input.on) {
      const { error } = await supa
        .from("caddies")
        .update({ sms_opt_in: false, sms_opt_out_at: new Date().toISOString() })
        .eq("id", caddie.id);
      if (error) throw error;
      revalidatePath("/caddie", "layout");
      revalidatePath(ROSTER_PATH);
      return { ok: true, value: { confirmed: false } };
    }

    if (!input.agreed) {
      return { ok: false, error: "Tick the box to agree to texts first." };
    }
    const phone = normalisePhone(input.phone);
    if (!phone) {
      return { ok: false, error: "That number does not look right. Use 10 digits, e.g. 831 459 9155." };
    }

    // The confirmation text goes to whatever number is typed, so it is sent
    // once per sign-up, not on every save: an unchanged sign-up sends nothing,
    // and a new number can be tried once every few minutes. Otherwise a
    // signed-in caddie could have the club text any number over and over.
    const { data: before } = await supa
      .from("caddies")
      .select("phone, sms_opt_in, sms_opt_in_at")
      .eq("id", caddie.id)
      .maybeSingle();
    if (before?.sms_opt_in && before.phone === phone) {
      return { ok: true, value: { confirmed: true } };
    }
    const lastAt = before?.sms_opt_in_at ? Date.parse(String(before.sms_opt_in_at)) : NaN;
    if (Number.isFinite(lastAt) && Date.now() - lastAt < OPT_IN_COOLDOWN_MS) {
      return { ok: false, error: "You just signed up. Wait a few minutes before changing the number." };
    }

    const { error } = await supa
      .from("caddies")
      .update({
        phone,
        sms_opt_in: true,
        sms_opt_in_at: new Date().toISOString(),
        sms_opt_out_at: null,
        sms_consent: SMS_CONSENT_TEXT,
      })
      .eq("id", caddie.id);
    if (error) {
      if (error.code === "23505") {
        return {
          ok: false,
          error: "Another caddie already has that number. Check it, or ask the Pro Shop.",
        };
      }
      throw error;
    }

    // Only when texting is actually live — a confirmation that cannot be sent
    // would be logged as a failure against a caddie who did nothing wrong.
    let confirmed = false;
    const settings = await getSettings();
    if (settings.smsEnabled && smsConfigured()) {
      const sent = await sendText(
        phone,
        "Pasatiempo Caddies: You're signed up for texts about caddie job offers and loop reminders. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to opt out.",
        { caddieId: caddie.id, template: "opt_in" },
      );
      confirmed = sent.ok;
    }

    revalidatePath("/caddie", "layout");
    revalidatePath(ROSTER_PATH);
    return { ok: true, value: { confirmed } };
  } catch (e) {
    return fail(e, "Could not save that.");
  }
}

// ---------------------------------------------------------------------------
// Roster
// ---------------------------------------------------------------------------

export interface CaddieInput {
  id?: string;
  fullName: string;
  phone: string; // as typed; normalised to E.164 here
  email: string;
  tierId: string | null;
  status: CaddieStatus;
  preferredContactMethod: ContactMethod;
  notes: string;
  /** What they would rather not be offered. Left alone when omitted. */
  jobPrefs?: JobPrefs;
  /**
   * The shop can stop texts for someone (they asked at the counter) but can
   * never start them — only the caddie can agree to be texted.
   */
  stopTexts?: boolean;
}

/** Clean a preferences object from the browser into one worth storing. */
function cleanPrefs(p: JobPrefs | undefined): JobPrefs {
  const read = readJobPrefs(p);
  return {
    avoid: LOOP_TYPES.filter((t) => read.avoid.includes(t)),
    note: read.note.trim().slice(0, 200),
  };
}

export async function saveCaddie(input: CaddieInput): Promise<Result<CaddieRec>> {
  try {
    await assertCaddieStaff();
    const fullName = input.fullName.trim();
    if (!fullName) return { ok: false, error: "A caddie needs a name." };

    const phone = normalisePhone(input.phone);
    if (input.phone.trim() && !phone) {
      return {
        ok: false,
        error: "That phone number does not look right. Use 10 digits, e.g. 831 459 9155.",
      };
    }
    const email = input.email.trim().toLowerCase() || null;

    // Mirrors caddies_reachable_chk. Checked here so the shop sees a sentence
    // rather than a constraint name.
    //
    // Contact details are optional: caddies sign in by QR code and hear about
    // loops by push, so a name alone is a working roster entry. Only a chosen
    // channel with nothing behind it is refused — "contact by SMS" with no
    // number is a broken setting, not a missing detail.
    if (input.preferredContactMethod === "SMS" && !phone) {
      return { ok: false, error: "A caddie contacted by SMS needs a phone number." };
    }
    if (input.preferredContactMethod === "Email" && !email) {
      return { ok: false, error: "A caddie contacted by email needs an email address." };
    }

    const supa = createAdminClient("caddie");
    const fields: Record<string, unknown> = {
      full_name: fullName,
      phone,
      email,
      tier_id: input.tierId,
      status: input.status,
      preferred_contact_method: input.preferredContactMethod,
      notes: input.notes.trim(),
    };
    if (input.jobPrefs) fields.job_prefs = cleanPrefs(input.jobPrefs);

    // Consent to texts was given for a number. A new number, or the shop being
    // asked to stop, ends it; the caddie can agree again from their phone.
    if (input.id) {
      const { data: before } = await supa
        .from("caddies")
        .select("phone, sms_opt_in")
        .eq("id", input.id)
        .maybeSingle();
      if (before?.sms_opt_in && (input.stopTexts || before.phone !== phone)) {
        fields.sms_opt_in = false;
        fields.sms_opt_out_at = new Date().toISOString();
      }
    }

    const q = input.id
      ? supa.from("caddies").update(fields).eq("id", input.id).select("*").single()
      : supa.from("caddies").insert(fields).select("*").single();

    const { data, error } = await q;
    if (error) {
      if (error.code === "23505") {
        return {
          ok: false,
          error: error.message.includes("phone")
            ? "Another caddie already has that phone number."
            : "Another caddie already has that email address.",
        };
      }
      throw error;
    }

    revalidatePath(ROSTER_PATH);
    revalidatePath(BOARD_PATH);
    return { ok: true, value: rowToCaddie(data) };
  } catch (e) {
    return fail(e, "Could not save the caddie.");
  }
}

/**
 * Move a caddie between tiers.
 *
 * Its own action rather than a saveCaddie round trip: promoting someone is a
 * one-tap job the shop does often, and it should not mean opening an edit form
 * and re-submitting every other field alongside it.
 */
export async function setCaddieTier(
  caddieId: string,
  tierId: string,
): Promise<Result> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");
    const { error } = await supa
      .from("caddies")
      .update({ tier_id: tierId })
      .eq("id", caddieId);
    if (error) throw error;
    revalidatePath(ROSTER_PATH);
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not change the caddie's tier.");
  }
}

export async function setCaddieStatus(
  caddieId: string,
  status: CaddieStatus,
): Promise<Result> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");
    const { error } = await supa
      .from("caddies")
      .update({ status })
      .eq("id", caddieId);
    if (error) throw error;
    revalidatePath(ROSTER_PATH);
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not change the caddie's status.");
  }
}

/**
 * Remove a caddie outright.
 *
 * Refused once they have any loop history — assignments cascade, so deleting
 * would silently erase who worked what. Setting them Inactive is almost always
 * what the shop actually means.
 */
export async function deleteCaddie(caddieId: string): Promise<Result> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");
    const { count, error: countErr } = await supa
      .from("assignments")
      .select("*", { count: "exact", head: true })
      .eq("caddie_id", caddieId);
    if (countErr) throw countErr;

    if ((count ?? 0) > 0) {
      return {
        ok: false,
        error:
          "This caddie has loop history. Set them Inactive instead — deleting would erase the record of loops they worked.",
      };
    }

    const { error } = await supa.from("caddies").delete().eq("id", caddieId);
    if (error) throw error;
    revalidatePath(ROSTER_PATH);
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not remove the caddie.");
  }
}

export interface InviteHandout {
  url: string;
  /** Inline SVG for the QR code — rendered on the server, no client library. */
  qrSvg: string;
  expiresAt: string;
}

/**
 * Mint a sign-in link for one caddie, as a URL and a QR code.
 *
 * This app sends no email and no SMS, so the link is handed over in person:
 * the shop shows the QR on the counter screen, or prints the handout and gives
 * it to the caddie. Reusable until it expires, because a scan that lands in a
 * camera app's own browser would otherwise burn the link and strand them — and
 * long-lived, because paper outlives the conversation. Minting a new one kills
 * the old link.
 */
export async function createInvite(
  caddieId: string,
): Promise<Result<InviteHandout>> {
  try {
    await assertCaddieStaff();
    const settings = await getSettings();
    const origin = await siteOrigin();
    const invite = await mintInvite(
      caddieId,
      origin,
      await currentEmail(),
      settings.inviteMinutes,
    );
    const qrSvg = await QRCode.toString(invite.url, {
      type: "svg",
      margin: 1,
      errorCorrectionLevel: "M",
    });
    revalidatePath(ROSTER_PATH);
    return { ok: true, value: { ...invite, qrSvg } };
  } catch (e) {
    return fail(e, "Could not create the sign-in link.");
  }
}

// The origin to build the invite URL from. NEXT_PUBLIC_SITE_URL wins when set
// and plausible; otherwise the request's own host, so a link minted on a phone
// on the club wifi still points somewhere that phone can reach.
//
// "Plausible" is doing real work here — see resolveOrigin. A localhost value
// left in a production environment used to win outright, and every invite it
// minted was dead on arrival.
async function siteOrigin(): Promise<string> {
  const h = await headers();
  return resolveOrigin({
    configured: process.env.NEXT_PUBLIC_SITE_URL,
    host: h.get("host"),
    proto: h.get("x-forwarded-proto"),
  });
}

/**
 * US-centric phone normalisation to E.164, which is what the check constraint
 * and Twilio both want. Ten digits get +1; anything already international is
 * kept as typed. Returns null for empty input, and null for anything that
 * cannot be made into a valid number so the caller can complain properly.
 */
function normalisePhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hadPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;

  let e164: string;
  if (hadPlus) e164 = `+${digits}`;
  else if (digits.length === 10) e164 = `+1${digits}`;
  else if (digits.length === 11 && digits.startsWith("1")) e164 = `+${digits}`;
  else return null;

  return /^\+[1-9][0-9]{7,14}$/.test(e164) ? e164 : null;
}

// ---------------------------------------------------------------------------
// Rates
// ---------------------------------------------------------------------------

/**
 * Set the caddie rate card.
 *
 * No money moves through this app — the player pays the caddie directly. These
 * figures exist so both sides see the same number before the loop goes out, so
 * they are stored in cents and only the Pro Shop can change them.
 */
export async function saveRates(rates: Record<string, number>): Promise<Result> {
  try {
    await assertCaddieStaff();
    const supa = createAdminClient("caddie");

    const clean: Record<string, number> = {};
    for (const [type, cents] of Object.entries(rates)) {
      clean[type] = Math.max(0, Math.round(Number(cents) || 0));
    }

    const { data, error: readErr } = await supa
      .from("settings")
      .select("data")
      .eq("id", 1)
      .maybeSingle();
    if (readErr) throw readErr;

    const next = { ...((data?.data ?? {}) as object), rates: clean };
    const { error } = await supa
      .from("settings")
      .update({ data: next, updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (error) throw error;

    revalidatePath(RATES_PATH);
    revalidatePath(BOARD_PATH);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Could not save the rates.");
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, Math.floor(Number(n) || lo)));
}

/**
 * A course-local "yyyy-mm-dd" + "HH:mm" as a real instant.
 *
 * Reads the zone offset at the naive instant, then again at the corrected one,
 * so a tee time on a DST changeover day still lands on the right hour.
 */
function localToInstant(day: string, time: string, tz: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) {
    return null;
  }
  const naive = new Date(`${day}T${time}:00Z`);
  if (Number.isNaN(naive.getTime())) return null;

  const offset = (at: Date) => {
    const p = Object.fromEntries(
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
        .map((x) => [x.type, x.value]),
    );
    const asUTC = Date.UTC(
      Number(p.year),
      Number(p.month) - 1,
      Number(p.day),
      Number(p.hour) % 24,
      Number(p.minute),
      Number(p.second),
    );
    return at.getTime() - asUTC;
  };

  const once = new Date(naive.getTime() + offset(naive));
  return new Date(naive.getTime() + offset(once)).toISOString();
}
