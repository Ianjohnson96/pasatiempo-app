import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorised } from "@/lib/hub/cron-auth";
import { logActivity } from "@/lib/hub/log";
import { runDueSchedules, sendSummaryIfDue } from "@/lib/maintenance/run";

// Fix Me's daily run (vercel.json, early morning Pacific): create the work
// orders recurring jobs are due to make, then send the summary email if
// today is its day. Safe to run twice: a schedule's occurrence can only make
// one job (unique index), and the summary records the day it went.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorised(request: NextRequest): boolean {
  return cronAuthorised(request.headers.get("authorization"));
}

export async function GET(request: NextRequest) {
  if (!authorised(request)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  try {
    const schedules = await runDueSchedules();
    const summary = await sendSummaryIfDue();
    if (schedules.created || schedules.failed || summary.sent)
      await logActivity({ actor: null, app: "maintenance", action: "cron.daily", detail: { ...schedules, summarySent: summary.sent } });
    return NextResponse.json({ ok: true, schedules, summary });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
