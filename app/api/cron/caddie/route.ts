import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorised } from "@/lib/hub/cron-auth";
import { logActivity } from "@/lib/hub/log";
import { createAdminClient } from "@/lib/supabase/admin";
import { caddieIsOn } from "@/lib/hub/sites";
import { getSettings } from "@/lib/caddie/data";
import { escalateTierOffers, processBoard, remindUpcomingLoops } from "@/lib/caddie/push";

// Housekeeping for the caddie section, run by Vercel Cron (see vercel.json).
//
// Without this, an offer nobody answered sits on the dispatch board as Pending
// for ever. The database refuses to accept it once the window has passed, so
// the loop is not really at risk — but the board lies about it, which is worse
// than useless when the shop is deciding who to ring next.
//
// Everything here is idempotent: running it twice changes nothing the second
// time, so a retried or overlapping invocation is harmless.

export const dynamic = "force-dynamic";

// Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Without the secret
// set the route stays closed rather than silently running for anyone who finds
// the URL — this endpoint mutates rows.
function authorised(request: NextRequest): boolean {
  return cronAuthorised(request.headers.get("authorization"));
}

export async function GET(request: NextRequest) {
  if (!authorised(request)) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  if (!(await caddieIsOn())) return NextResponse.json({ ok: true, skipped: "switched off" });

  const supa = createAdminClient("caddie");

  // One retry, because this runs once a day and nothing notices it failing.
  //
  // Observed in testing: the first call after a cold start came back "JWT
  // issued at future". Supabase mints a short-lived token from the secret key
  // at the edge, and it can land a moment ahead of PostgREST's clock. Every
  // call after it succeeded. A daily job that gives up on a blip is a job that
  // quietly stops running.
  async function sweep(
    fn: string,
    args?: Record<string, unknown>,
  ): Promise<number> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { data, error } = await supa.rpc(fn, args);
      if (!error) return Number(data ?? 0);
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw new Error(`${fn}: ${error.message}`);
    }
    return 0;
  }

  // Each step runs on its own: one failing (say, the reminders) must not stop
  // the later ones (releasing jobs to the board) for the whole day. Failures
  // are collected, logged to the activity page and answered with a 500, so a
  // bad run shows in Vercel and in Club Hub.
  const errors: string[] = [];
  async function step<T>(name: string, fn: () => Promise<T>, none: T): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
      return none;
    }
  }

  // Sequential rather than parallel: three concurrent cold connections are
  // what provoked the failure, and nothing here is time-critical.
  // Close out played loops first: a completed loop is no longer live, so
  // nothing below should treat it as if it were.
  // How long after the tee time a loop counts as played, as set in Settings.
  const completedLoops = await step(
    "complete past loops",
    async () => sweep("complete_past_loops", { p_grace_hours: (await getSettings()).completeAfterHours }),
    0,
  );
  const expiredOffers = await step("expire stale offers", () => sweep("expire_stale_offers"), 0);
  const purgedSessions = await step("purge sessions", () => sweep("purge_expired_sessions"), 0);
  const purgedInvites = await step("purge invites", () => sweep("purge_expired_invites"), 0);
  const purgedDevices = await step("purge devices", () => sweep("purge_dead_push_subscriptions"), 0);

  // Reminders last: the purges above clear out dead endpoints first, so the
  // send is not wasted against phones that are already gone.
  const reminders = await step("reminders", () => remindUpcomingLoops(), { reminded: 0, devices: 0 });
  const escalated = await step("widen tier offers", () => escalateTierOffers(), { widened: 0, notified: 0 });
  // Open posted jobs whose release time, horizon or first-refusal window has
  // now passed. After expire_stale_offers above, so a next-up offer that has
  // just run out is seen as over on this same pass.
  const board = await step("open board", () => processBoard(), { announced: 0, offered: 0 });

  if (errors.length) {
    console.error("Caddie daily run:", errors.join(" | "));
    await logActivity({ actor: null, app: "caddie", action: "cron.daily_failed", detail: { errors } });
  }
  return NextResponse.json(
    {
      ok: errors.length === 0,
      errors,
      completedLoops,
      expiredOffers,
      purgedSessions,
      purgedInvites,
      purgedDevices,
      remindedLoops: reminders.reminded,
      reminderDevices: reminders.devices,
      widenedLoops: escalated.widened,
      boardOpened: board.announced,
      firstRefusals: board.offered,
      widenedDevices: escalated.notified,
      ranAt: new Date().toISOString(),
    },
    { status: errors.length ? 500 : 200 },
  );
}
