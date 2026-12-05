import Link from "next/link";
import { display, text } from "@/components/events/fonts";
import "./staff-bar.css";

// The one top bar every staff app shares: the app's own name on the left, the
// same "← Club Hub" link in the same place, then who is signed in. Public pages
// never render it. It loads the Event Planner's two faces itself (the font
// variables sit on the bar), so it looks the same outside the planner's scope.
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
    <header className={`appbar staffbar ${display.variable} ${text.variable}`}>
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
