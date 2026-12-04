import Link from "next/link";
import { age, initials, isOverdue, nameOf } from "@/lib/maintenance/rules";
import { PRIORITY_LABEL, STATUS_LABEL, type MxPerson, type Priority, type Status, type WorkOrder } from "@/lib/maintenance/types";
import Icon from "./Icon";

// Small pieces every Fix Me screen shares. Server components (no state).

export function StatusPill({ status }: { status: Status }) {
  return <span className={`fx-status ${status}`}>{STATUS_LABEL[status]}</span>;
}

export function PrioTag({ priority, quiet }: { priority: Priority; quiet?: boolean }) {
  if (quiet && (priority === "normal" || priority === "low")) return null;
  return <span className={`fx-prio ${priority}`}>{PRIORITY_LABEL[priority]}</span>;
}

export function Avatar({ email, people }: { email: string | null; people: MxPerson[] }) {
  if (!email) return <span className="fx-avatar none" title="Nobody yet">?</span>;
  const n = nameOf(email, people);
  return (
    <span className="fx-avatar" title={n}>
      {initials(n)}
    </span>
  );
}

/** "Thu Dec 4" — short club dates. */
export function shortDate(d: string): string {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

export function dueText(wo: Pick<WorkOrder, "dueOn" | "status">, today: string): { text: string; late: boolean } | null {
  if (!wo.dueOn) return null;
  const late = isOverdue(wo, today);
  if (wo.dueOn === today) return { text: "Needed today", late: false };
  return { text: `${late ? "Was needed" : "Needed by"} ${shortDate(wo.dueOn)}`, late };
}

/** On a new job: whether the maintenance team has opened it yet (the reporter's first question). */
export function SeenMark({ wo, people }: { wo: Pick<WorkOrder, "seenAt" | "seenBy">; people: MxPerson[] }) {
  return wo.seenAt ? (
    <span className="fx-seen yes" title={`Seen by ${nameOf(wo.seenBy, people)}`}>
      Seen
    </span>
  ) : (
    <span className="fx-seen" title="The maintenance team hasn't opened it yet">
      Not seen
    </span>
  );
}

/** Who's on it / what it's waiting on / whether it's been seen, in one short line. */
export function whereItStands(wo: WorkOrder, people: MxPerson[]): string | null {
  if (wo.status === "in_progress" && wo.assignee) return `${nameOf(wo.assignee, people).split(" ")[0]} is on it`;
  if (wo.status === "on_hold") return [wo.holdReason, wo.expectedOn && `expected ${shortDate(wo.expectedOn)}`].filter(Boolean).join(" · ") || null;
  return null;
}

export function JobRow({ wo, people, today }: { wo: WorkOrder; people: MxPerson[]; today: string }) {
  const due = dueText(wo, today);
  const stands = whereItStands(wo, people);
  return (
    <Link href={`/admin/fix-me/wo/${wo.number}`} className={`fx-row${wo.priority === "urgent" && wo.status !== "done" ? " urgent" : ""}`}>
      {wo.thumb ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived private URLs: next/image would cache them
        <img className="fx-thumb" src={wo.thumb} alt="" loading="lazy" />
      ) : (
        <span className="fx-thumb">
          <Icon name={wo.scheduleId ? "repeat" : "wrench"} />
        </span>
      )}
      <span className="fx-row-main">
        <span className="fx-row-title">{wo.title}</span>
        <span className="fx-row-meta">
          <span>#{wo.number}</span>
          {wo.areaName && <span>{wo.areaName}</span>}
          {due ? <span className={due.late ? "late" : undefined}>{due.text}</span> : <span>{age(wo.createdAt)} ago</span>}
        </span>
        {stands && <span className="fx-row-stands">{stands}</span>}
      </span>
      <span className="fx-row-side">
        <PrioTag priority={wo.priority} quiet />
        <StatusPill status={wo.status} />
        {wo.status === "open" && <SeenMark wo={wo} people={people} />}
      </span>
    </Link>
  );
}

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: { href: string; label: string } }) {
  return (
    <div className="fx-empty">
      <strong>{title}</strong>
      {children}
      {action && (
        <div>
          <Link href={action.href} className="fx-btn">
            {action.label}
          </Link>
        </div>
      )}
    </div>
  );
}
