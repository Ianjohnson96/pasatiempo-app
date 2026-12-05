// How often "email me my manage link" may be answered: once per email and
// event every 10 minutes, and 60 emails a day in all. Pure: the caller reads
// the counts from the database.

export const LINK_COOLDOWN_MS = 600_000;
export const LINK_DAILY_CAP = 60;

export function linkRequestDecision(a: {
  lastForThisEmailAndEvent: Date | null;
  sentInLast24h: number;
  now: Date;
}): "send" | "cooldown" | "cap" {
  if (a.sentInLast24h >= LINK_DAILY_CAP) return "cap";
  if (a.lastForThisEmailAndEvent && a.now.getTime() - a.lastForThisEmailAndEvent.getTime() < LINK_COOLDOWN_MS)
    return "cooldown";
  return "send";
}
