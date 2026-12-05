import type { MxPerson, Priority, Status } from "./types";

// Who hears about what. Pure and tested (recipients.test.ts); ./notify.ts does
// the sending. The person who caused the change never gets an alert about it.

export type AlertEvent =
  | { kind: "created"; priority: Priority }
  | { kind: "assigned"; to: string }
  | { kind: "status"; to: Status }
  | { kind: "comment" }
  | { kind: "scheduled" };

export interface AlertTargets {
  push: string[];
  email: string[];
}

interface Ctx {
  actor: string | null;
  reportedBy: string;
  assignee: string | null;
  watchers: readonly string[];
  people: readonly MxPerson[];
}

export function recipients(ev: AlertEvent, c: Ctx): AlertTargets {
  const team = c.people.filter((p) => p.role === "tech" || p.role === "admin").map((p) => p.email);
  const followers = [c.reportedBy, c.assignee, ...c.watchers].filter(Boolean) as string[];
  const techs = () => c.people.filter((p) => p.role === "tech").map((p) => p.email);

  let push: string[] = [];
  let email: string[] = [];
  switch (ev.kind) {
    case "created":
      // The whole team hears about new work. Urgent also lands in inboxes,
      // techs' included: a phone without the app installed mustn't miss it.
      push = team;
      if (ev.priority === "urgent") email = team;
      break;
    case "assigned":
      push = [ev.to];
      email = [ev.to];
      break;
    case "status":
      push = followers;
      // Closing the loop with whoever reported it is the moment that builds trust.
      if (ev.to === "done") email = [c.reportedBy];
      // Waiting, with what on and until when: the reporter's "so when?" answered.
      if (ev.to === "on_hold") email = [c.reportedBy];
      // A reporter marking their own job completed, or reopening it ("still
      // broken"): the team needs to know, whether or not anyone had started.
      if (c.actor && !team.includes(c.actor.toLowerCase())) {
        push = [...push, ...techs()];
        // "Still broken" is worth an inbox too: the team thought it was done.
        if (ev.to === "open") email = techs();
      }
      break;
    case "comment":
      push = followers;
      break;
    case "scheduled":
      push = c.assignee ? [c.assignee] : techs();
      if (!push.length) push = team;
      break;
  }
  // Scheduled jobs have no person behind them.
  const real = (e: string) => e.includes("@");
  const clean = (list: string[]) => [...new Set(list.map((e) => e.toLowerCase()))].filter((e) => real(e) && e !== c.actor?.toLowerCase());
  return { push: clean(push), email: clean(email) };
}
