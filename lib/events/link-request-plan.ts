// What "Find my entry" does with a request, decided from the rate-limit reads
// only. It never looks at whether the address has an entry, so a stranger and
// a member get the same outcome until the (invisible) send. A failed read
// fails closed: nothing is sent.

import { linkRequestDecision } from "./link-limits";

export function linkRequestPlan(a: {
  count: number | null; // null when the count read failed
  last: Date | null;
  lastFailed: boolean;
  now: Date;
}): "cap" | "send" | "skip" {
  if (a.count === null) return "skip";
  const d = linkRequestDecision({
    lastForThisEmailAndEvent: a.last,
    sentInLast24h: a.count,
    now: a.now,
  });
  if (d === "cap") return "cap";
  if (a.lastFailed || d === "cooldown") return "skip";
  return "send";
}
