import type { Metadata } from "next";
import SignInShell from "@/components/hub/SignInShell";
import ForgotForm from "@/components/hub/ForgotForm";

export const metadata: Metadata = { title: "Reset your password · Club Hub" };

// Staff password reset, on the Club Hub's title page.
export default function ForgotPage() {
  return (
    <SignInShell eyebrow="Club Hub" title="Reset your password">
      <ForgotForm />
    </SignInShell>
  );
}
