import type { Metadata } from "next";
import SignInShell from "@/components/hub/SignInShell";
import StaffLogin from "@/components/hub/StaffLogin";

export const metadata: Metadata = { title: "Sign in · Club Hub" };

// Staff sign-in for every Pasatiempo app: the Club Hub's title page.
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reset?: string; notice?: string }> }) {
  const { reset, notice } = await searchParams;
  const message =
    notice === "not-staff"
      ? "This login isn't set up for the Club Hub. Ask the super admin if you need access."
      : reset === "expired"
        ? "That reset link has expired or was already used. Ask for a new one below."
        : undefined;
  return (
    <SignInShell title="Club Hub">
      {message && (
        <p className="signin-notice" role="alert">
          {message}
        </p>
      )}
      <StaffLogin />
    </SignInShell>
  );
}
