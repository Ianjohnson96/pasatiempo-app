import Link from "next/link";
import "./staff-bar.css";

// The one top bar every staff app shares: the app's own name on the left, the
// same "← Club Hub" link in the same place, then who is signed in. Public pages
// never render it.
export default function StaffBar({
  app,
  home,
  email,
}: {
  app: string;
  home: string;
  email: string | null;
}) {
  return (
    <header className="appbar staffbar">
      <div className="appbar-inner">
        <Link href={home} className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark.png" alt="" />
          <span className="brand-word">Pasatiempo</span>
          <span className="brand-sub">{app}</span>
        </Link>
        <span className="spacer" />
        <nav className="staffbar-nav" aria-label="Staff">
          <Link href="/admin" className="navlink">
            ← Club Hub
          </Link>
        </nav>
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
