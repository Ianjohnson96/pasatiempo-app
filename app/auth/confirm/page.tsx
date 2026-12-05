import type { Metadata } from "next";
import { redirect } from "next/navigation";
import SignInShell from "@/components/hub/SignInShell";
import { parseConfirmParams } from "@/lib/hub/confirm-link";
import { confirmSignInLink } from "@/lib/hub/confirm-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Continue · Club Hub", robots: { index: false, follow: false } };

type Params = { token_hash?: string | string[]; type?: string | string[]; code?: string | string[]; next?: string | string[] };

// Landing for the links in Supabase's auth emails (password reset, invite) and
// the sign-in links copied from People & access, in either style:
//   ?token_hash=…&type=recovery|invite|magiclink — works on any device
//   ?code=… — Supabase's default link; works in the browser that asked for it
// Opening the link uses nothing: the person presses Continue, which runs
// confirmSignInLink. Mail scanners open links but don't press buttons, so they
// can't spend the one-time link first (lib/hub/confirm-link.ts).
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const link = parseConfirmParams(params);
  if (!link) redirect("/login?reset=expired");
  const type = link.kind === "otp" ? link.type : null;
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const title = type === "invite" ? "Welcome to the Club Hub" : type === "recovery" ? "Set a new password" : "Sign in";
  const lead =
    type === "invite"
      ? "Press Continue to finish setting up your sign-in, then choose your password."
      : type === "recovery"
        ? "Press Continue to choose a new password."
        : "Press Continue to sign in.";

  return (
    <SignInShell eyebrow="Club Hub" title={title}>
      <form action={confirmSignInLink} className="signin-card">
        {link.kind === "otp" ? (
          <>
            <input type="hidden" name="token_hash" value={link.tokenHash} />
            <input type="hidden" name="type" value={link.type} />
          </>
        ) : (
          <input type="hidden" name="code" value={link.code} />
        )}
        {next && <input type="hidden" name="next" value={next} />}
        <p className="signin-lead">{lead}</p>
        <button type="submit" className="signin-btn">
          Continue
        </button>
      </form>
      <p className="signin-links" style={{ color: "var(--muted)" }}>
        The link in your email works once.
      </p>
    </SignInShell>
  );
}
