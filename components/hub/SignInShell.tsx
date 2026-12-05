import "@/app/signin.css";
import { display, text } from "@/components/events/fonts";

// The Club Hub's front door: the cream title page shared by sign-in, password
// reset and set-a-password. Styles are scoped to `.signin` (app/signin.css).
export default function SignInShell({
  eyebrow = "Pasatiempo Golf Club",
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`signin ${display.variable} ${text.variable}`}>
      <main className="signin-main">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="signin-logo" src="/brand/pasatiempo-logo-1929.png" alt="Pasatiempo, 1929" width={86} height={150} />
        <p className="signin-eyebrow">{eyebrow}</p>
        <h1 className="signin-title">{title}</h1>
        <div className="signin-rule" aria-hidden="true" />
        {children}
      </main>
      <footer className="signin-foot">Staff sign-in for the club&apos;s apps · Est. 1929</footer>
    </div>
  );
}
