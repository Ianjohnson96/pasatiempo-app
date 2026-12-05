"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { setView } from "@/lib/maintenance/actions";
import Icon, { type IconName } from "./Icon";

// Fix Me's navigation: a bottom tab bar on phones (Report in the middle, in
// reach of a thumb) that becomes a left rail on a desk screen.

const B = "/admin/fix-me";

interface Tab {
  href: string;
  label: string;
  icon: IconName;
  match: (p: string) => boolean;
  report?: boolean;
  /** Only on the desk rail, not the phone's tab bar. */
  desk?: boolean;
}

/** `team`: the techs and admins, who plan: they get the Planner, and Reports on the desk rail. Everyone else reports and follows the board. */
export default function TabBar({ team = false }: { team?: boolean }) {
  const path = usePathname() ?? "";
  const tabs: Tab[] = [
    { href: B, label: "Home", icon: "home", match: (p) => p === B },
    { href: `${B}/jobs`, label: "Jobs", icon: "list", match: (p) => p.startsWith(`${B}/jobs`) || p.startsWith(`${B}/wo`) },
    { href: `${B}/report`, label: "Report", icon: "plus", match: (p) => p.startsWith(`${B}/report`), report: true },
    { href: `${B}/equipment`, label: "Equipment", icon: "wrench", match: (p) => p.startsWith(`${B}/equipment`) || p.startsWith(`${B}/vendors`) },
  ];
  if (team) {
    tabs.push({
      href: `${B}/calendar`,
      label: "Planner",
      icon: "calendar",
      match: (p) => p.startsWith(`${B}/calendar`) || p.startsWith(`${B}/recurring`),
    });
    // Reports: on the desk rail; on a phone it's a button on the Planner.
    tabs.push({ href: `${B}/reports`, label: "Reports", icon: "chart", match: (p) => p.startsWith(`${B}/reports`), desk: true });
  }
  return (
    <nav className="fx-tabs" aria-label="Fix Me">
      <div className="fx-tabs-inner" style={{ "--tabs": tabs.filter((t) => !t.desk).length } as React.CSSProperties}>
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={`fx-tab${t.report ? " fx-tab-report" : ""}${t.desk ? " desk-only" : ""}`}
            aria-current={t.match(path) ? "page" : undefined}
          >
            {t.report ? (
              <span className="fx-tab-plus">
                <Icon name="plus" />
              </span>
            ) : (
              <Icon name={t.icon} />
            )}
            <span>{t.report ? "Report" : t.label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Shown on every screen while an admin sees Fix Me as a tech or a reporter. */
export function ViewBanner({ as }: { as: "tech" | "reporter" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function back() {
    setBusy(true);
    await setView(null);
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="fx-viewbar" role="status">
      <span>
        <b>Seeing Fix Me as {as === "tech" ? "a tech" : "a reporter"}.</b> What you do is real and shows your name.
      </span>
      <button type="button" onClick={back} disabled={busy}>
        {busy ? "Switching…" : "Back to admin"}
      </button>
    </div>
  );
}
