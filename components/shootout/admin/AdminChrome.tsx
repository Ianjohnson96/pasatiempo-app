import Image from "next/image";
import Link from "next/link";
import { SEASON_LABEL, type Shootout } from "@/lib/shootout/types";

// The staff screens' top bar and, inside one Shootout, its header and tabs.

export type ShootoutTab = "bracket" | "teams" | "emails" | "settings";

export function AdminBar({ email }: { email: string }) {
  return (
    <div className="sho-admin-bar">
      <div className="sho-admin-bar-inner">
        <Link href="/admin" className="home">
          <Image src="/brand/pasatiempo-logo-1929-reverse.png" alt="" width={18} height={31} />
          Club Hub
        </Link>
        <span className="sep">/</span>
        <Link href="/admin/shootout">Shootouts</Link>
        <span className="spacer" />
        <span className="who">{email}</span>
        <form action="/auth/signout" method="post" style={{ margin: 0 }}>
          <button className="btn secondary small" type="submit">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}

export function ShootoutHead({ s, active, isAdmin, children }: { s: Shootout; active: ShootoutTab; isAdmin: boolean; children?: React.ReactNode }) {
  const tabs: { key: ShootoutTab; label: string; href: string }[] = [
    { key: "bracket", label: "Bracket & results", href: `/admin/shootout/${s.id}` },
    ...(isAdmin
      ? [
          { key: "teams" as const, label: "Teams", href: `/admin/shootout/${s.id}/teams` },
          { key: "emails" as const, label: "Emails", href: `/admin/shootout/${s.id}/emails` },
          { key: "settings" as const, label: "Settings", href: `/admin/shootout/${s.id}/settings` },
        ]
      : []),
  ];
  return (
    <div className="sho-admin-head">
      <div className="sho-admin-head-inner">
        <h1>
          {SEASON_LABEL[s.season]} Shootout <span className="yr">{s.seasonLabel}</span>
        </h1>
        <div className="meta">
          <span className={`sho-tag${s.published ? " live" : ""}`}>{s.published ? "Published" : "Not published yet"}</span>
          {s.featured && <span className="sho-tag cur">Shown at /shootout</span>}
          {children}
        </div>
        <nav className="sho-admin-tabs">
          {tabs.map((t) => (
            <Link key={t.key} href={t.href} className={t.key === active ? "on" : ""}>
              {t.label}
            </Link>
          ))}
          {s.published && (
            <a className="ext" href={s.featured ? "/shootout" : `/shootout/${s.slug}`} target="_blank" rel="noopener noreferrer">
              View public page
            </a>
          )}
        </nav>
      </div>
    </div>
  );
}
