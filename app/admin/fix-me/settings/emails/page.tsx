import Link from "next/link";
import EmailEditor from "@/components/fix-me/EmailEditor";
import { mailProvider } from "@/lib/mail";
import { pageCtx } from "@/lib/maintenance/page";
import { getSettings } from "@/lib/maintenance/run";
import { DEFAULT_SETTINGS } from "@/lib/maintenance/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Emails" };

// Settings → Emails (admins): the wording of each email Fix Me sends.
export default async function EmailsPage() {
  const ctx = await pageCtx();
  if (!ctx.admin) {
    return (
      <main className="fx-page">
        <Link href="/admin/fix-me/settings" className="fx-back">
          ‹ Settings
        </Link>
        <h1 className="fx-h1">Emails</h1>
        <p className="fx-sub">Only Fix Me admins can change the emails.</p>
      </main>
    );
  }
  const settings = await getSettings().catch(() => DEFAULT_SETTINGS);
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://app.pasatiempo.com").replace(/\/$/, "");
  return (
    <main className="fx-page wide">
      <Link href="/admin/fix-me/settings" className="fx-back">
        ‹ Settings
      </Link>
      <h1 className="fx-h1">Emails</h1>
      <p className="fx-sub">
        The words in each email Fix Me sends. The job&apos;s details, the photo and the progress track fill in around them.
        {!mailProvider() && " Email isn't set up on this site yet, so these only go out once it is."}
      </p>
      <EmailEditor saved={settings.emails ?? {}} site={site} mailOn={!!mailProvider()} me={ctx.email} />
    </main>
  );
}
