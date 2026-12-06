import Link from "next/link";
import { AppSettings, MyAlerts, ViewAs } from "@/components/fix-me/SettingsForms";
import { db, listAreas, listGroups } from "@/lib/maintenance/data";
import { mailProvider } from "@/lib/mail";
import { vapidPublicKey } from "@/lib/maintenance/notify";
import { pageCtx } from "@/lib/maintenance/page";
import { getSettings } from "@/lib/maintenance/run";
import { DEFAULT_SETTINGS, type MxSettings } from "@/lib/maintenance/settings";
import type { Area, AreaGroup } from "@/lib/maintenance/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const ctx = await pageCtx();
  let prefRow: { push?: boolean; email_alerts?: boolean; digest?: boolean } | null = null;
  try {
    const { data } = await db().from("notify_prefs").select("push, email_alerts, digest").eq("email", ctx.email).maybeSingle();
    prefRow = data;
  } catch {
    prefRow = null;
  }
  const prefs = { push: prefRow?.push !== false, email: prefRow?.email_alerts !== false, digest: prefRow?.digest !== false };
  let settings: MxSettings = DEFAULT_SETTINGS;
  let areas: Area[] = [];
  let groups: AreaGroup[] = [];
  if (ctx.admin) {
    [settings, areas, groups] = await Promise.all([
      getSettings().catch(() => DEFAULT_SETTINGS),
      listAreas().catch(() => []),
      listGroups().catch(() => []),
    ]);
  }
  return (
    <main className="fx-page">
      <Link href="/admin/fix-me" className="fx-back">
        ‹ Home
      </Link>
      <h1 className="fx-h1">Settings</h1>
      <p className="fx-sub">{ctx.admin ? "Your alerts, and how Fix Me runs for everyone." : "How Fix Me reaches you."}</p>
      {ctx.realRole === "admin" && <ViewAs current={ctx.role} />}
      <MyAlerts vapidKey={vapidPublicKey()} prefs={prefs} />
      {ctx.admin && (
        <>
          <h2 className="fx-h2">For everyone</h2>
          {(() => {
            const via = mailProvider();
            return (
              <div className={`fx-notice ${via ? "ok" : "err"}`}>
                {via === "resend"
                  ? "Email: connected to Resend. Alerts and the summary send from the club's address."
                  : via === "smtp"
                    ? "Email: sending through SMTP."
                    : "Email isn't set up, so alerts and the summary only go out as phone alerts. Connect Resend to the Vercel project (Integrations → Resend), then redeploy."}
              </div>
            );
          })()}
          <Link href="/admin/fix-me/settings/emails" className="fx-card fx-setlink">
            <span>
              <strong>Emails</strong>
              <small>Change the wording of the urgent alert, &ldquo;It&rsquo;s fixed&rdquo;, the summary and the rest, and see each one as you type.</small>
            </span>
            <span aria-hidden="true">›</span>
          </Link>
          <Link href="/admin/fix-me/settings/areas" className="fx-card fx-setlink">
            <span>
              <strong>Areas</strong>
              <small>
                {groups.length} group{groups.length === 1 ? "" : "s"} and {areas.length} area{areas.length === 1 ? "" : "s"} on the report form. Add,
                rename, move, hide or delete them, and add groups like Hollins House.
              </small>
            </span>
            <span aria-hidden="true">›</span>
          </Link>
          <AppSettings initial={settings} />
          <Link href="/admin/people" className="fx-card fx-setlink" style={{ marginTop: 12 }}>
            <span>
              <strong>People &amp; access</strong>
              <small>Who can use Fix Me, and as what: admin, maintenance team or reporter. Send someone a sign-in link.</small>
            </span>
            <span aria-hidden="true">›</span>
          </Link>
        </>
      )}
    </main>
  );
}
