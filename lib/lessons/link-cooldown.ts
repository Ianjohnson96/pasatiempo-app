// At most one Lesson Book password link per 10 minutes, so the "forgot" form
// can't be used to flood the owner's inbox. Pure: the caller passes what it read.

export const LINK_COOLDOWN_MS = 10 * 60 * 1000;

/**
 * Whether a new link may go out. Fails closed: if the last-sent read failed or
 * its timestamp can't be understood, nothing is sent.
 */
export function shouldSendLink(a: { lastSentAt: string | null; readFailed: boolean; now: Date }): boolean {
  if (a.readFailed) return false;
  if (a.lastSentAt === null) return true;
  const last = Date.parse(a.lastSentAt);
  if (Number.isNaN(last)) return false;
  return a.now.getTime() - last >= LINK_COOLDOWN_MS;
}
