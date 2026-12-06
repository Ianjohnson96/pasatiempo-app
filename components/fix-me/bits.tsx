import Link from "next/link";
import { age, initials, isOverdue, nameOf } from "@/lib/maintenance/rules";
import { placeText } from "@/lib/maintenance/queue";
import { clubDay, shortDate, trackSteps } from "@/lib/maintenance/track";
import { PRIORITY_LABEL, STATUS_LABEL, type Item, type MxPerson, type Priority, type Status, type WorkOrder } from "@/lib/maintenance/types";

// Small pieces every Fix Me screen shares. Server components (no state).

export { shortDate, stamp } from "@/lib/maintenance/track";

export function StatusPill({ status }: { status: Status }) {
  return <span className={`fx-status ${status}`}>{STATUS_LABEL[status]}</span>;
}

export function PrioTag({ priority, quiet }: { priority: Priority; quiet?: boolean }) {
  if (quiet && (priority === "normal" || priority === "low")) return null;
  return <span className={`fx-prio ${priority}`}>{PRIORITY_LABEL[priority]}</span>;
}

export function Avatar({ email, people }: { email: string | null; people: MxPerson[] }) {
  if (!email)
    return (
      <span className="fx-avatar none" title="Nobody yet">
        ?
      </span>
    );
  const n = nameOf(email, people);
  return (
    <span className="fx-avatar" title={n}>
      {initials(n)}
    </span>
  );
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

export type Tone = "urgent" | "new" | "working" | "waiting" | "done" | "cancelled";

const first = (email: string | null, people: MxPerson[]) => nameOf(email, people).split(" ")[0];

/**
 * Where a job stands, in the words a reporter would use, and the colour of
 * its rail. One line replaces the old stack of pills (status + seen + who).
 */
export function standing(wo: WorkOrder, people: MxPerson[]): { tone: Tone; text: string } {
  const active = wo.status === "open" || wo.status === "in_progress" || wo.status === "on_hold";
  const urgent = active && wo.priority === "urgent";
  switch (wo.status) {
    case "open": {
      const line = wo.queuePlace ? `${placeText(wo.queuePlace)}${wo.assignee ? ` for ${first(wo.assignee, people)}` : ""}` : null;
      return { tone: urgent ? "urgent" : "new", text: line ?? (wo.seenAt ? `Seen by ${first(wo.seenBy, people)}` : "Not seen yet") };
    }
    case "in_progress":
      return { tone: urgent ? "urgent" : "working", text: wo.assignee ? `${first(wo.assignee, people)} is on it` : "Being worked on" };
    case "on_hold": {
      const reason = (wo.holdReason ?? "Waiting").replace(/:.*/, "");
      return { tone: urgent ? "urgent" : "waiting", text: `${reason}${wo.expectedOn ? `, expected ${shortDate(wo.expectedOn)}` : ""}` };
    }
    case "done":
      return { tone: "done", text: wo.doneAt ? `Fixed ${shortDate(clubDay(wo.doneAt))}` : "Fixed" };
    case "cancelled":
      return { tone: "cancelled", text: "Cancelled" };
  }
}

/** Kept for the desk table: who's on it / what it's waiting on. */
export function whereItStands(wo: WorkOrder, people: MxPerson[]): string | null {
  if (wo.status === "in_progress" || wo.status === "on_hold") return standing(wo, people).text;
  return null;
}

/**
 * A job in a list, set like a work ticket: the number big on the left, a rail
 * in the colour of where it stands, the title, where it is, and one line on
 * where it's at. A photo shows only when there is one.
 */
export function JobRow({ wo, people, today, mine = false }: { wo: WorkOrder; people: MxPerson[]; today: string; mine?: boolean }) {
  const due = dueText(wo, today);
  const st = standing(wo, people);
  const active = wo.status === "open" || wo.status === "in_progress" || wo.status === "on_hold";
  const where = [wo.areaName, wo.itemName].filter(Boolean).join(", ");
  return (
    <Link href={`/admin/fix-me/wo/${wo.number}`} className={`fx-ticket tone-${st.tone}`}>
      {/* Read as "Job 1042: Ice machine leaking. Kitchen. Urgent, Next up, …" */}
      <span className="fx-ticket-no">
        <span className="sr">Job </span>
        {wo.number}
        <span className="sr">: </span>
      </span>
      <span className="fx-ticket-main">
        <span className="fx-ticket-title">
          {wo.title}
          <span className="sr">. </span>
        </span>
        {where && (
          <span className="fx-ticket-where">
            {where}
            <span className="sr">. </span>
          </span>
        )}
        <span className="fx-ticket-meta">
          {active && wo.priority === "urgent" && <span className="flag urgent">Urgent</span>}
          {active && wo.priority === "high" && <span className="flag high">High</span>}
          <span className="state">{st.text}</span>
          {active && due && <span className={due.late ? "due late" : "due"}>{due.text}</span>}
          {!active && !due && <span className="due">{age(wo.createdAt)} ago</span>}
          {wo.scheduleId && <span className="due">Recurring</span>}
          {mine && <span className="flag mine">Your report</span>}
        </span>
      </span>
      {wo.thumb && (
        // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived private URLs: next/image would cache them
        <img className="fx-ticket-photo" src={wo.thumb} alt="" loading="lazy" />
      )}
    </Link>
  );
}

export function Track({ wo, people, me, today }: { wo: WorkOrder; people: MxPerson[]; me: string; today: string }) {
  if (wo.status === "cancelled") return null;
  const steps = trackSteps(wo, people, me, today);
  return (
    <ol className="fx-track" aria-label="Where this job stands">
      {steps.map((s) => (
        <li key={s.key} className={`${s.state}${s.tone ? ` ${s.tone}` : ""}`} aria-current={s.state === "now" ? "step" : undefined}>
          <span className="node" aria-hidden />
          <span className="label">{s.label}</span>
          {s.detail && <span className="detail">{s.detail}</span>}
          {s.at && <span className="at">{s.at}</span>}
        </li>
      ))}
    </ol>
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

// Shared with the equipment list (a client component) and the item's page (a
// server component), so it lives here rather than in either.
export function daysTo(d: string, today: string): number {
  return Math.round((Date.parse(d) - Date.parse(today)) / 86400000);
}

/** The warranty, as a badge. In the list (`quiet`), an expired one says nothing: it's on the item's page. */
export function warrantyBadge(item: Pick<Item, "warrantyEndsOn">, today: string, quiet = false) {
  if (!item.warrantyEndsOn) return null;
  const days = daysTo(item.warrantyEndsOn, today);
  if (days < 0) return quiet ? null : <span className="fx-badge gray">Out of warranty</span>;
  if (days <= WARRANTY_SOON)
    return (
      <span className="fx-badge" title={`Warranty ends ${shortDate(item.warrantyEndsOn)}`}>
        Warranty to {shortDate(item.warrantyEndsOn).replace(/^\w+, /, "")}
      </span>
    );
  return <span className="fx-badge green">Under warranty</span>;
}

export const WARRANTY_SOON = 60;

// Shared by the vendor list (client) and a vendor's page (server).
/** Two letters for the plaque: "Coastal Refrigeration" → "CR". */
export function monogram(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !/^(the|and|of|inc|llc|co)$/i.test(w));
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? words[0]?.[1] ?? "")).toUpperCase() || "?";
}

/** Equipment and Vendors share the Equipment tab: this switch sits under the page's band on both. */
export function EquipmentNav({ at }: { at: "equipment" | "vendors" }) {
  return (
    <nav className="fx-subnav" aria-label="Equipment and vendors">
      <Link href="/admin/fix-me/equipment" aria-current={at === "equipment" ? "page" : undefined}>
        Equipment
      </Link>
      <Link href="/admin/fix-me/vendors" aria-current={at === "vendors" ? "page" : undefined}>
        Vendors
      </Link>
    </nav>
  );
}
