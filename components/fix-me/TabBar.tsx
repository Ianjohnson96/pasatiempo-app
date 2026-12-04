"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
}

export default function TabBar({ admin }: { admin: boolean }) {
  const path = usePathname() ?? "";
  const tabs: Tab[] = [
    { href: B, label: "Home", icon: "home", match: (p) => p === B },
    { href: `${B}/jobs`, label: "Jobs", icon: "list", match: (p) => p.startsWith(`${B}/jobs`) || p.startsWith(`${B}/wo`) },
    { href: `${B}/report`, label: "Report", icon: "plus", match: (p) => p.startsWith(`${B}/report`), report: true },
    { href: `${B}/equipment`, label: "Equipment", icon: "wrench", match: (p) => p.startsWith(`${B}/equipment`) },
    {
      href: `${B}/calendar`,
      label: admin ? "Planner" : "Calendar",
      icon: "calendar",
      match: (p) => p.startsWith(`${B}/calendar`) || p.startsWith(`${B}/recurring`) || p.startsWith(`${B}/settings`),
    },
  ];
  return (
    <nav className="fx-tabs" aria-label="Fix Me">
      <div className="fx-tabs-inner">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={t.report ? "fx-tab fx-tab-report" : "fx-tab"}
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
