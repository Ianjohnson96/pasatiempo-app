import "../hub.css";
import { redirect } from "next/navigation";
import { createAdminClient, createHubClient } from "@/lib/supabase/admin";
import { getPerson, hasApp, isAppAdmin, roleIn, signedInEmail } from "@/lib/hub/access";
import { APPS, type AppKey } from "@/lib/hub/apps";
import { caddieIsOn } from "@/lib/hub/sites";
import HubView from "@/components/hub/HubView";
import { reportStatus } from "@/lib/merch/reminders";
import { pacificToday } from "@/lib/merch/schedule";
import { buildBracket, currentRound, progress } from "@/lib/shootout/bracket";
import { clubToday, monthDay } from "@/lib/shootout/format";
import { getCurrentPublished, getResults, getTeams, listShootouts } from "@/lib/shootout/data";
import { hubCounts } from "@/lib/maintenance/data";

// Staff dashboard — one home for every Pasatiempo app. The proxy makes sure
// someone is signed in; each tile below appears only for people with access to
// that app (lib/hub/access.ts). The super admin also sees the public-site
// switches and People & access.
//
// Every tile carries a photograph of the course rather than an icon. The club
// is the brand, and a hub that looks like any other dashboard tells staff
// nothing about where they are.
export const dynamic = "force-dynamic";

async function eventsStats() {
  try {
    const s = createAdminClient("events");
    const [{ count: events }, { count: regs }] = await Promise.all([
      s.from("events").select("*", { count: "exact", head: true }),
      s.from("registrations").select("*", { count: "exact", head: true }),
    ]);
    return { events: events ?? 0, regs: regs ?? 0, ok: true };
  } catch {
    return { events: 0, regs: 0, ok: false };
  }
}

async function mhiStats() {
  try {
    const s = createAdminClient("mhi");
    const [{ count: teams }, { count: players }] = await Promise.all([
      s.from("teams").select("*", { count: "exact", head: true }),
      s.from("team_players").select("*", { count: "exact", head: true }),
    ]);
    return { teams: teams ?? 0, players: players ?? 0, ok: true };
  } catch {
    return { teams: 0, players: 0, ok: false };
  }
}

async function caddieStats() {
  try {
    const s = createAdminClient("caddie");
    const [{ count: caddies }, { count: open }] = await Promise.all([
      s
        .from("caddies")
        .select("*", { count: "exact", head: true })
        .eq("status", "Active"),
      s
        .from("loops")
        .select("*", { count: "exact", head: true })
        .in("status", ["Unassigned", "Partially Assigned"]),
    ]);
    return { caddies: caddies ?? 0, open: open ?? 0, ok: true };
  } catch {
    return { caddies: 0, open: 0, ok: false };
  }
}

// The current Shootout (the one at /shootout, else the newest): how far along
// it is and what's due.
async function shootoutStats() {
  try {
    const s = (await getCurrentPublished()) ?? (await listShootouts())[0];
    if (!s) return { name: null, teams: 0, decided: 0, total: 0, round: null, ok: true };
    const [teams, results] = await Promise.all([getTeams(s.id), getResults(s.id)]);
    const b = buildBracket(teams, results, s);
    const p = progress(b);
    const cur = currentRound(s.rounds, clubToday());
    const spec = cur ? s.rounds[cur.index] : undefined;
    return {
      name: `${s.season === "summer" ? "Summer" : "Winter"} ${s.seasonLabel}`,
      teams: teams.length,
      decided: p.decided,
      total: p.total,
      round: b.champion ? "complete" : spec ? `${spec.name.toLowerCase()} due ${spec.endsOn ? monthDay(spec.endsOn) : "soon"}` : null,
      ok: true,
    };
  } catch {
    return { name: null, teams: 0, decided: 0, total: 0, round: null, ok: false };
  }
}

// Fix Me: what's open, urgent, overdue and on this person's plate.
async function maintenanceStats(email: string) {
  try {
    return { ...(await hubCounts(email)), ok: true };
  } catch {
    return { open: 0, urgent: 0, overdue: 0, mine: 0, ok: false };
  }
}

async function siteSwitches(): Promise<Record<string, boolean>> {
  const { data } = await createHubClient().from("sites").select("key, enabled");
  return Object.fromEntries((data ?? []).map((s) => [s.key, s.enabled]));
}

// The Pro Shop's reporting calendar: what's due or overdue right now (lib/merch/schedule.ts).
async function merchReports() {
  try {
    const open = await reportStatus(pacificToday());
    return open.filter((r) => r.status === "due" || r.status === "overdue");
  } catch {
    return [];
  }
}

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const { denied } = await searchParams;
  const person = await getPerson();
  // The proxy already sends signed-out visitors to /login; this keeps the page safe on its own.
  if (!person) redirect((await signedInEmail()) ? "/auth/not-staff" : "/login");
  // Soft navigation doesn't re-run the /admin layout, so a person set inactive
  // while signed in is sent to sign out here too (/auth/not-staff signs them out).
  const email = person.email;
  const see = (app: AppKey) => hasApp(person, app);
  const isSuper = person.isSuper;
  const managesPeople = isSuper || (Object.keys(APPS) as AppKey[]).some((a) => isAppAdmin(person, a));

  const caddieOn = await caddieIsOn();
  const [ev, mhi, cad, sites, reports, sho, mx] = await Promise.all([
    see("events") ? eventsStats() : null,
    isSuper ? mhiStats() : null,
    see("caddie") && caddieOn ? caddieStats() : null,
    isSuper ? siteSwitches() : Promise.resolve({} as Record<string, boolean>),
    see("merch") ? merchReports() : Promise.resolve([]),
    see("shootout") ? shootoutStats() : null,
    see("maintenance") ? maintenanceStats(email) : null,
  ]);
  const keys = Object.keys(APPS) as AppKey[];
  return (
    <HubView
      email={email}
      isSuper={isSuper}
      managesPeople={managesPeople}
      denied={denied}
      apps={Object.fromEntries(keys.map((k) => [k, see(k)]))}
      roles={Object.fromEntries(keys.map((k) => [k, roleIn(person, k) ?? ""]).filter(([, r]) => r))}
      ev={ev}
      mhi={mhi}
      cad={cad}
      caddieOn={caddieOn}
      sites={sites}
      reports={reports}
      sho={sho}
      mx={mx}
    />
  );
}
