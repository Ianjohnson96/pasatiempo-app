import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow/700.css";
import "@fontsource/barlow-semi-condensed/500.css";
import "@fontsource/barlow-semi-condensed/600.css";
import "@fontsource/barlow-semi-condensed/700.css";
import "./fixme.css";
import Image from "next/image";
import Link from "next/link";
import type { Metadata, Viewport } from "next";
import Icon from "@/components/fix-me/Icon";
import TabBar, { ViewBanner } from "@/components/fix-me/TabBar";
import { pageCtx } from "@/lib/maintenance/page";
import { can } from "@/lib/maintenance/rules";

// Fix Me: the staff app for reporting what's broken and tracking it to done.
// Installs on a phone as its own home-screen app (public/fix-me.webmanifest),
// which is also what lets iPhones receive its alerts.
export const metadata: Metadata = {
  title: { default: "Fix Me", template: "%s · Fix Me" },
  manifest: "/fix-me.webmanifest",
  appleWebApp: { capable: true, title: "Fix Me", statusBarStyle: "black-translucent" },
  icons: { apple: "/fix-me-icon-180.png" },
};

export const viewport: Viewport = {
  themeColor: "#1e2916",
  viewportFit: "cover",
};

export default async function FixMeLayout({ children }: { children: React.ReactNode }) {
  const ctx = await pageCtx(); // signs the person in and checks they have Fix Me, before any screen renders
  return (
    <div className="fx">
      <header className="fx-top">
        {ctx.role !== ctx.realRole && ctx.role !== "admin" && <ViewBanner as={ctx.role} />}
        <div className="fx-top-inner">
          <Link href="/admin/fix-me" className="fx-brand">
            <Image src="/logo-mark.png" alt="" width={30} height={30} />
            Fix Me
          </Link>
          <span className="spacer" />
          {/* Settings, for everyone: their own alerts, and for admins how Fix Me runs. */}
          <Link href="/admin/fix-me/settings" className="fx-top-set">
            <Icon name="settings" />
            <span>{ctx.realRole === "admin" ? "Settings" : "My alerts"}</span>
          </Link>
          <Link href="/admin" className="fx-top-link">
            Club Hub
          </Link>
        </div>
      </header>
      {children}
      <TabBar reports={can(ctx.role, "plan", ctx.email)} />
    </div>
  );
}
