import Link from "next/link";
import StaffBar from "@/components/hub/StaffBar";

export default function AppBar({
  admin = false,
  email,
}: {
  admin?: boolean;
  email?: string | null;
}) {
  if (admin) {
    return (
      <>
        <StaffBar app="Event Planner" home="/admin/events" email={email ?? null} />
        <nav className="staffbar-sub" aria-label="Event Planner">
          <Link href="/admin/events">All events</Link>
        </nav>
      </>
    );
  }
  return (
    <header className="appbar">
      <div className="appbar-inner">
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark.png" alt="" />
          <span className="brand-word">Pasatiempo</span>
          <span className="brand-sub">Event Planner</span>
        </Link>
        <span className="spacer" />
        {email && (
          <>
            <span className="navlink u-email" style={{ opacity: 0.85 }}>
              {email}
            </span>
            <form action="/auth/signout" method="post" style={{ margin: 0 }}>
              <button type="submit" className="navlink" style={{ background: "none", border: "none", cursor: "pointer", font: "inherit" }}>
                Sign out
              </button>
            </form>
          </>
        )}
      </div>
    </header>
  );
}
