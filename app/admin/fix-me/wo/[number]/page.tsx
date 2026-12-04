import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, PrioTag, shortDate, StatusPill } from "@/components/fix-me/bits";
import CommentBox from "@/components/fix-me/CommentBox";
import Gallery from "@/components/fix-me/Gallery";
import Icon from "@/components/fix-me/Icon";
import JobControls from "@/components/fix-me/JobControls";
import { getWorkOrder, markSeen } from "@/lib/maintenance/data";
import { pageCtx } from "@/lib/maintenance/page";
import { age, isOverdue, nameOf } from "@/lib/maintenance/rules";
import { PRIORITY_LABEL, STATUS_LABEL, type MxPerson, type Priority, type Status, type WoEvent } from "@/lib/maintenance/types";

// One job: the photo first (a tech recognises the job before reading it),
// then what, where and who, the controls, and the thread — comments and
// every change, in order.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ number: string }> }) {
  return { title: `#${(await params).number}` };
}

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });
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

export default async function JobPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ sent?: string; metoo?: string }> }) {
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
  const reporter = wo.reportedBy === "scheduled" ? "Recurring schedule" : nameOf(wo.reportedBy, ctx.people);

  return (
    <main className="fx-page">
      <Link href="/admin/fix-me/jobs" className="fx-back">
        <span style={{ width: 18, height: 18, display: "inline-flex" }}>
          <Icon name="back" />
        </span>
        Jobs
      </Link>

      {sp.sent && (
        <div className="fx-notice ok">Sent. The maintenance team has been told. This page shows when they&apos;ve seen it, and you&apos;ll hear when it&apos;s fixed.</div>
      )}
      {sp.metoo && <div className="fx-notice ok">Added your note to this job, so it isn&apos;t reported twice.</div>}

      <Gallery photos={heroPhotos} hero />

      <div className="fx-wo-head">
        <span className="fx-wo-num">#{wo.number}</span>
        <StatusPill status={wo.status} />
        <PrioTag priority={wo.priority} />
        {wo.scheduleId && <span className="fx-badge gray">Recurring</span>}
      </div>
      <h1 className="fx-wo-title">{wo.title}</h1>
      {active && (
        <div className="fx-stands">
          {wo.seenAt ? (
            <span>
              <strong>Seen</strong> by {nameOf(wo.seenBy, ctx.people)} · {when(wo.seenAt)}
            </span>
          ) : (
            <span className="no">Not seen by the maintenance team yet</span>
          )}
          {wo.status === "in_progress" && wo.assignee && (
            <span>
              <strong>{wo.assignee === ctx.email ? "You're" : `${nameOf(wo.assignee, ctx.people)}'s`}</strong> on it
            </span>
          )}
        </div>
      )}
      {wo.status === "on_hold" && (
        <div className="fx-hold">
          Waiting{wo.holdReason ? `: ${wo.holdReason}` : ""}
          {wo.expectedOn && (
            <div style={{ fontWeight: 650, marginTop: 2 }}>
              {wo.expectedOn < ctx.today ? `Was expected ${shortDate(wo.expectedOn)}` : `Expected ${shortDate(wo.expectedOn)}`}
            </div>
          )}
        </div>
      )}
      {wo.details && <p className="fx-details">{wo.details}</p>}

      <div className="fx-facts">
        <div className="fx-fact">
          <div className="k">Where</div>
          <div className="v">
            {wo.areaName ?? "Not given"}
            {wo.spot && <div className="fx-hint">{wo.spot}</div>}
          </div>
        </div>
        <div className="fx-fact">
          <div className="k">Equipment</div>
          <div className="v">{wo.itemId ? <Link href={`/admin/fix-me/equipment/${wo.itemId}`}>{wo.itemName}</Link> : "—"}</div>
        </div>
        <div className="fx-fact">
          <div className="k">Reported</div>
          <div className="v">
            {reporter}, {age(wo.createdAt)} ago
          </div>
        </div>
        <div className="fx-fact">
          <div className="k">When</div>
          <div className="v" style={late ? { color: "#b3262c", fontWeight: 650 } : undefined}>
            {wo.dueOn ? `${late ? "Overdue · needed " : "Needed by "}${shortDate(wo.dueOn)}` : "No date"}
            {wo.timingNote && <div className="fx-hint">Best time: {wo.timingNote}</div>}
          </div>
        </div>
      </div>

      <JobControls wo={wo} role={ctx.role} me={ctx.email} people={ctx.people} following={following} today={ctx.today} />

      <h2 className="fx-h2">Updates</h2>
      <ol className="fx-thread">
        {events.map((e) =>
          e.kind === "comment" ? (
            <li key={e.id} className="fx-ev">
              <Avatar email={e.actor} people={ctx.people} />
              <div>
                <div className="fx-ev-head">
                  <strong>{nameOf(e.actor, ctx.people)}</strong> · {when(e.createdAt)}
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
                  <strong>{e.actor ? nameOf(e.actor, ctx.people) : "Fix Me"}</strong> {activity(e, ctx.people)} · {when(e.createdAt)}
                </div>
                {e.kind === "status" && e.toValue !== "on_hold" && e.body && <div className="fx-ev-body">{e.body}</div>}
              </div>
            </li>
          ),
        )}
      </ol>
      <CommentBox id={wo.id} />
    </main>
  );
}
