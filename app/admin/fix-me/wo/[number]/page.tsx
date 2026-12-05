import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, shortDate, stamp, standing, Track } from "@/components/fix-me/bits";
import CommentBox from "@/components/fix-me/CommentBox";
import Gallery from "@/components/fix-me/Gallery";
import Icon from "@/components/fix-me/Icon";
import JobControls from "@/components/fix-me/JobControls";
import { EditDetails, FollowToggle, JobFacts, JobManage } from "@/components/fix-me/JobExtras";
import { getWorkOrder, itemVendor, listAreas, listItems, listVendors, markSeen } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { can, isOverdue, nameOf } from "@/lib/maintenance/rules";
import { PRIORITY_LABEL, STATUS_LABEL, type MxPerson, type Priority, type Status, type WoEvent } from "@/lib/maintenance/types";

// One job, set like a work ticket: the number and what's wrong, the four-step
// track (reported, seen, working on it or waiting, fixed) that answers the
// reporter's question before they read anything else, the description and
// photos, the team's buttons, the facts, then the thread — comments and every
// change, in order.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ number: string }> }) {
  return { title: `#${(await params).number}` };
}

function activity(e: WoEvent, people: MxPerson[]): string {
  switch (e.kind) {
    case "created":
      return e.body ? e.body.replace(/^./, (c) => c.toLowerCase()) : "reported this";
    case "status":
      if (e.toValue === "on_hold") return `marked this waiting${e.body ? `: ${e.body}` : ""}`;
      if (e.toValue === "in_progress") return e.fromValue === "open" ? "started on this" : "got back to work on this";
      if (e.toValue === "done") return e.actor && people.find((p) => p.email === e.actor)?.role === "reporter" ? "marked this completed" : "marked this done";
      if (e.toValue === "open" && e.fromValue === "done") return "reopened this: still broken";
      return `moved this to ${STATUS_LABEL[e.toValue as Status] ?? e.toValue}`;
    case "assign":
      return e.toValue ? (e.toValue === e.actor ? "took this job" : `assigned it to ${nameOf(e.toValue, people)}`) : "unassigned it";
    case "priority":
      return `set priority to ${PRIORITY_LABEL[e.toValue as Priority] ?? e.toValue}`;
    case "edit":
      return (e.body ?? "edited the details").replace(/^./, (c) => c.toLowerCase());
    default:
      return "";
  }
}

export default async function JobPage({
  params,
  searchParams,
}: {
  params: Promise<{ number: string }>;
  searchParams: Promise<{ sent?: string; metoo?: string }>;
}) {
  const [{ number }, sp, ctx] = await Promise.all([params, searchParams, pageCtx()]);
  const d = await getWorkOrder(number).catch(() => null);
  if (!d) notFound();
  const { wo, events, photos, watchers } = d;
  // The maintenance team opening a job is what the reporter wants to know about.
  // Admins browsing don't count: "seen" should mean Patrick or his assistant saw it.
  if (ctx.role === "tech" && !wo.seenAt && (await markSeen(wo.id, ctx.email))) {
    wo.seenAt = new Date().toISOString();
    wo.seenBy = ctx.email;
  }
  const active = wo.status === "open" || wo.status === "in_progress" || wo.status === "on_hold";
  // The hero strip shows what was sent with the report; later photos stay on their comments.
  const heroPhotos = photos.filter((p) => !p.eventId || events.find((e) => e.id === p.eventId)?.kind === "created");
  const following = watchers.includes(ctx.email) || wo.reportedBy === ctx.email || wo.assignee === ctx.email;
  const late = isOverdue(wo, ctx.today);
  const reporter = wo.reportedBy === "scheduled" ? "Recurring schedule" : wo.reportedBy === ctx.email ? "You" : nameOf(wo.reportedBy, ctx.people);
  const st = standing(wo, ctx.people);
  const where = [wo.areaName, wo.itemName].filter(Boolean).join(", ");
  const flag = active && (wo.priority === "urgent" || wo.priority === "high") ? PRIORITY_LABEL[wo.priority] : null;
  // Reporters edit their own report until it's done; techs and admins any open job.
  const canEdit = active && can(ctx.role, "edit", ctx.email, wo);
  const [areas, items] = canEdit ? await Promise.all([listAreas().catch(() => []), listItems().catch(() => [])]) : [[], []];
  // The vendor: the team picks from the directory; everyone sees who's called out (or who services the equipment) with a tap to call.
  const [vendors, eqVendor] = await Promise.all([
    can(ctx.role, "items", ctx.email) || wo.vendorId ? listVendors().catch(() => []) : Promise.resolve([]),
    itemVendor(wo.itemId).catch(() => null),
  ]);

  return (
    <main className="fx-page wide">
      <Link href="/admin/fix-me/jobs" className="fx-back">
        <span style={{ width: 18, height: 18, display: "inline-flex" }}>
          <Icon name="back" />
        </span>
        Jobs
      </Link>

      <header className={`fx-jobhead tone-${st.tone}`}>
        <span className="no">
          <span className="sr">Job </span>
          {wo.number}
        </span>
        <div className="txt">
          <h1>{wo.title}</h1>
          {where && <p className="where">{where}</p>}
          {(flag || wo.scheduleId || wo.status === "cancelled") && (
            <p className="fx-ticket-meta">
              {flag && <span className={`flag ${wo.priority}`}>{flag}</span>}
              {wo.status === "cancelled" && <span className="state">Cancelled</span>}
              {wo.scheduleId && <span className="due">Recurring</span>}
            </p>
          )}
        </div>
      </header>

      {sp.sent && (
        <div className="fx-notice ok">
          Sent. The maintenance team has been told. This page shows when they&apos;ve seen it, and you&apos;ll hear when it&apos;s fixed.
        </div>
      )}
      {sp.metoo && <div className="fx-notice ok">Added your note to this job, so it isn&apos;t reported twice.</div>}

      {/* Phone: one column, facts before the thread. Desk: the story on the left, the facts beside it. */}
      <div className="fx-job">
        <div className="fx-job-top">
          <Track wo={wo} people={ctx.people} me={ctx.email} today={ctx.today} />
          {wo.status === "on_hold" && (
            <p className="fx-holdnote">
              {wo.holdReason ?? "Waiting"}.
              {wo.expectedOn && (
                <strong> {wo.expectedOn < ctx.today ? `Was expected ${shortDate(wo.expectedOn)}.` : `Expected ${shortDate(wo.expectedOn)}.`}</strong>
              )}
            </p>
          )}

          {wo.details && <p className="fx-details">{wo.details}</p>}
          <Gallery photos={heroPhotos} hero />

          <JobControls wo={wo} role={ctx.role} me={ctx.email} people={ctx.people} today={ctx.today} />
        </div>
        <aside className="fx-job-side" aria-label="About this job">
          <JobFacts wo={wo} role={ctx.role} me={ctx.email} reporter={reporter} late={late} vendors={vendors} itemVendor={eqVendor} />
          {canEdit && <EditDetails key={wo.updatedAt} wo={wo} areas={areas} items={items} />}
        </aside>
        <div className="fx-job-thread">
          <h2 className="fx-h2">
            Updates
            <FollowToggle id={wo.id} following={following} />
          </h2>
          <ol className="fx-thread">
            {events.map((e) =>
              e.kind === "comment" ? (
                <li key={e.id} className="fx-ev">
                  <Avatar email={e.actor} people={ctx.people} />
                  <div>
                    <div className="fx-ev-head">
                      <strong>{nameOf(e.actor, ctx.people)}</strong> <time dateTime={e.createdAt}>{stamp(e.createdAt)}</time>
                    </div>
                    {e.body && <div className="fx-ev-body">{e.body}</div>}
                    {e.photos.length > 0 && <Gallery photos={e.photos} />}
                  </div>
                </li>
              ) : (
                <li key={e.id} className="fx-ev activity">
                  <span className="dot" />
                  <div>
                    <div className="fx-ev-head">
                      <strong>{e.actor ? nameOf(e.actor, ctx.people) : "Fix Me"}</strong> {activity(e, ctx.people)}{" "}
                      <time dateTime={e.createdAt}>{stamp(e.createdAt)}</time>
                    </div>
                    {e.kind === "status" && e.toValue !== "on_hold" && e.body && <div className="fx-ev-body">{e.body}</div>}
                    {e.photos.length > 0 && <Gallery photos={e.photos} />}
                  </div>
                </li>
              ),
            )}
          </ol>
          <CommentBox id={wo.id} />
          <JobManage wo={wo} role={ctx.role} me={ctx.email} team={ctx.team} />
        </div>
      </div>
    </main>
  );
}
