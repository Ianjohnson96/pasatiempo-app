import webpush, { type PushSubscription } from "web-push";
import { isPushSubscription } from "@/lib/push-endpoint";
import { sendMail } from "@/lib/mail";
import { db, listPeople, signPaths } from "./data";
import { alertEmail } from "./email";
import { recipients, type AlertEvent } from "./recipients";
import { withDefaults } from "./settings";
import { PRIORITY_LABEL, STATUS_LABEL, type WorkOrder } from "./types";

// Sends Fix Me alerts: web push to installed phones, email for the few
// things worth an inbox (urgent reports, "it's fixed", waiting with a date,
// still broken). Who gets what is decided in ./recipients.ts; what the
// emails look like in ./email.ts.
//
// Uses the same VAPID keys as the caddie portal (.env: NEXT_PUBLIC_VAPID_PUBLIC_KEY,
// VAPID_PRIVATE_KEY) but its own subscriptions table, so the two apps never
// reach each other's devices. Alerts never block the change that caused them:
// every failure here is swallowed and counted.

let vapid: boolean | null = null;
function pushReady(): boolean {
  if (vapid !== null) return vapid;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (vapid = false);
  webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:admin@pasatiempo.com", pub, priv);
  return (vapid = true);
}

export function vapidPublicKey(): string | null {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null;
}

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://app.pasatiempo.com").replace(/\/$/, "");
}

export function woPath(wo: Pick<WorkOrder, "number">): string {
  return `/admin/fix-me/wo/${wo.number}`;
}

interface Message {
  title: string;
  body: string;
  urgent?: boolean;
}

function message(ev: AlertEvent, wo: WorkOrder, actorName: string, comment?: string): Message {
  const where = wo.areaName ? `, ${wo.areaName}` : "";
  switch (ev.kind) {
    case "created":
      return {
        title: `${ev.priority === "urgent" ? "URGENT: " : ""}#${wo.number} ${wo.title}`,
        body: `${actorName} reported it${where}. ${PRIORITY_LABEL[wo.priority]} priority.`,
        urgent: ev.priority === "urgent",
      };
    case "assigned":
      return { title: `Assigned to you: #${wo.number}`, body: `${wo.title}${where}` };
    case "status":
      return {
        title: `#${wo.number} is ${STATUS_LABEL[ev.to].toLowerCase()}`,
        body: `${wo.title}. ${actorName} moved it to ${STATUS_LABEL[ev.to]}${wo.holdReason && ev.to === "on_hold" ? `: ${wo.holdReason}` : ""}.`,
      };
    case "comment":
      return { title: `${actorName} on #${wo.number}`, body: comment ? comment.slice(0, 140) : "Added a photo." };
    case "scheduled":
      return { title: `Scheduled: ${wo.title}`, body: `Due ${wo.dueOn ?? "today"}${where}.` };
  }
}

async function prefsFor(emails: string[]): Promise<Map<string, { push: boolean; email: boolean }>> {
  const out = new Map<string, { push: boolean; email: boolean }>();
  if (!emails.length) return out;
  const { data } = await db().from("notify_prefs").select("email, push, email_alerts").in("email", emails);
  for (const r of data ?? []) out.set(String(r.email), { push: r.push !== false, email: r.email_alerts !== false });
  return out;
}

async function sendPush(emails: string[], msg: Message, url: string, tag: string): Promise<number> {
  if (!emails.length || !pushReady()) return 0;
  const { data } = await db().from("push_subscriptions").select("endpoint, p256dh, auth").in("email", emails);
  let sent = 0;
  const payload = JSON.stringify({ title: msg.title, body: msg.body, url, tag, urgent: !!msg.urgent });
  await Promise.all(
    (data ?? []).map(async (r) => {
      const sub: PushSubscription = { endpoint: String(r.endpoint), keys: { p256dh: String(r.p256dh), auth: String(r.auth) } };
      // Saved before endpoints were checked: never call a host that isn't a push service.
      if (!isPushSubscription({ endpoint: sub.endpoint, ...sub.keys })) return;
      try {
        await webpush.sendNotification(sub, payload, { urgency: msg.urgent ? "high" : "normal", TTL: 60 * 60 * 24 });
        sent += 1;
        await db().from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("endpoint", sub.endpoint);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // The browser threw the subscription away (uninstalled, permission revoked).
        if (code === 404 || code === 410) await db().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      }
    }),
  );
  return sent;
}

/** Photo links in an email last a month: long enough to open it later, not forever. */
const EMAIL_PHOTO_SECONDS = 30 * 24 * 3600;

async function sendEmail(emails: string[], ev: AlertEvent, wo: WorkOrder, actorName: string, reporter: string, note?: string, photoPaths: string[] = []): Promise<void> {
  if (!emails.length) return;
  // Only sign a link when an email is actually going out with it.
  const photo = photoPaths.length ? ((await signPaths(photoPaths.slice(0, 1), EMAIL_PHOTO_SECONDS).catch(() => new Map())).get(photoPaths[0]) ?? null) : null;
  // The admins' wording (Settings → Emails). Read here, not through run.ts, which imports this file.
  const { data } = await db().from("settings").select("data").eq("id", 1).maybeSingle();
  const copy = withDefaults(data?.data).emails;
  const mail = alertEmail(ev, wo, { site: siteUrl(), actor: actorName, reporter, note, photos: photoPaths.length, photo, copy });
  if (!mail) return;
  const errors = await Promise.all(emails.map((to) => sendMail({ to, subject: mail.subject, text: mail.text, html: mail.html })));
  errors.forEach((err, i) => {
    if (err) console.error(`Fix Me alert (#${wo.number}, ${ev.kind}) to ${emails[i]} failed: ${err}`);
  });
}

/**
 * Alert the right people about a change. Never throws: an alert failing must
 * not undo a fix someone just recorded.
 */
export async function notify(ev: AlertEvent, wo: WorkOrder, actor: string | null, opts: { comment?: string; note?: string; watchers?: string[]; photoPaths?: string[] } = {}): Promise<void> {
  try {
    const people = await listPeople();
    let watchers = opts.watchers;
    if (!watchers) {
      const { data } = await db().from("watchers").select("email").eq("work_order_id", wo.id);
      watchers = (data ?? []).map((w) => String(w.email));
    }
    const t = recipients(ev, { actor, reportedBy: wo.reportedBy, assignee: wo.assignee, watchers, people });
    const prefs = await prefsFor([...new Set([...t.push, ...t.email])]);
    const actorName = people.find((p) => p.email === actor)?.name || (actor ? actor.split("@")[0] : "Scheduled maintenance");
    const msg = message(ev, wo, actorName, opts.comment);
    const url = woPath(wo);
    await Promise.all([
      sendPush(t.push.filter((e) => prefs.get(e)?.push !== false), msg, url, `wo-${wo.id}`),
      sendEmail(
        t.email.filter((e) => prefs.get(e)?.email !== false),
        ev,
        wo,
        actorName,
        wo.reportedBy === "scheduled" ? "Recurring schedule" : people.find((p) => p.email === wo.reportedBy)?.name || wo.reportedBy.split("@")[0],
        opts.note,
        opts.photoPaths,
      ),
    ]);
  } catch (e) {
    // Never thrown on (see above), but never hidden either.
    console.error(`Fix Me alerts for #${wo.number} (${ev.kind}) crashed:`, e);
  }
}
