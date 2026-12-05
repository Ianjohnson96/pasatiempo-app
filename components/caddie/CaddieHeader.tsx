import Link from "next/link";
import StaffBar from "@/components/hub/StaffBar";
import { getSettings } from "@/lib/caddie/data";

// Shared chrome for the three caddie admin screens. A server component — it
// only needs the signed-in email, which the page already has.

const TABS = [
  { href: "/admin/caddie", key: "dispatch", label: "Dispatch" },
  // Every job in date order and who is filling it. Visible to all caddie
  // staff; the page itself keeps drop history to Caddie Program admins.
  { href: "/admin/caddie/jobs", key: "jobs", label: "Jobs" },
  { href: "/admin/caddie/calendar", key: "calendar", label: "Calendar" },
  {
    href: "/admin/caddie/availability",
    key: "availability",
    label: "Who's free",
  },
  { href: "/admin/caddie/roster", key: "roster", label: "Roster" },
  { href: "/admin/caddie/tiers", key: "tiers", label: "Tiers" },
  { href: "/admin/caddie/rates", key: "rates", label: "Rates" },
  // What each caddie has had, and how they have behaved getting it. The
  // counter does not see this: it is one caddie's earnings next to another's,
  // which is the caddie master's business. The page enforces it as well —
  // hiding a tab is not a permission.
  { href: "/admin/caddie/ledger", key: "ledger", label: "Fair share" },
  // The rules everything above runs under. Admins only, for the same reason.
  { href: "/admin/caddie/settings", key: "settings", label: "Settings" },
] as const;

// Tabs only a Caddie Program admin sees.
const ADMIN_ONLY = new Set<string>(["ledger", "settings"]);

export type CaddieTab = (typeof TABS)[number]["key"];

export default async function CaddieHeader({
  email,
  active,
  isGlobalAdmin = false,
}: {
  email: string;
  active: CaddieTab;
  isGlobalAdmin?: boolean;
}) {
  // Read here rather than threaded through nine pages: whether Fair share is
  // switched on decides whether its tab exists at all.
  const { fairShareEnabled } = await getSettings();
  const tabs = TABS.filter(
    (t) =>
      (!ADMIN_ONLY.has(t.key) || isGlobalAdmin) &&
      (t.key !== "ledger" || fairShareEnabled),
  );
  return (
    <>
      <StaffBar app="Caddie Program" home="/admin/caddie" email={email} />

      <div className="container" style={{ paddingBottom: 0 }}>
        <div className="seg" style={{ marginTop: 18 }}>
          {tabs.map((t) => (
            <Link
              key={t.key}
              href={t.href}
              className={t.key === active ? "segbtn on" : "segbtn"}
            >
              {t.label}
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
