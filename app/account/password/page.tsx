import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getPerson, signedInEmail } from "@/lib/hub/access";
import SignInShell from "@/components/hub/SignInShell";
import PasswordForm from "@/components/hub/PasswordForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your password · Club Hub" };

// Set a new password: after following a reset email, or any time from the dashboard.
export default async function PasswordPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const email = await signedInEmail();
  if (!email) redirect("/login?next=/account/password");
  if (!(await getPerson())) redirect("/auth/not-staff");
  const { reset } = await searchParams;
  const fromReset = reset === "1" || reset === "invite";
  const title = reset === "invite" ? "Choose your password" : fromReset ? "Set a new password" : "Change your password";
  return (
    <SignInShell eyebrow="Club Hub" title={title}>
      <PasswordForm email={email} fromReset={fromReset} />
    </SignInShell>
  );
}
