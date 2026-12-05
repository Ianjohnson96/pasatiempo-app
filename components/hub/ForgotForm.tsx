"use client";

import { useState } from "react";
import Link from "next/link";
import { requestPasswordReset } from "@/lib/hub/password";

// Staff password reset: request an email with a link to set a new password.
export default function ForgotForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    await requestPasswordReset(email);
    setBusy(false);
    setSent(true);
  }

  if (sent) {
    return (
      <>
        <div className="signin-card" role="status">
          <p className="signin-lead" style={{ color: "var(--ink)" }}>
            If {email} has a Pasatiempo staff sign-in, a reset link is on its way. It works once and expires after an hour.
          </p>
          <p className="signin-lead" style={{ marginBottom: 0 }}>
            Nothing arrived after a few minutes? Check spam, or ask the person who runs your app to set a new password for you.
          </p>
        </div>
        <p className="signin-links">
          <Link href="/login">Back to sign in</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <form onSubmit={onSubmit} className="signin-card">
        <p className="signin-lead">Enter the email you sign in with. We&apos;ll send a link to set a new password.</p>
        <label htmlFor="forgot-email">Email</label>
        <input
          id="forgot-email"
          type="email"
          autoComplete="username"
          inputMode="email"
          placeholder="you@pasatiempo.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          maxLength={320}
        />
        <button type="submit" className="signin-btn" disabled={busy}>
          {busy ? "Sending…" : "Email me a reset link"}
        </button>
      </form>
      <p className="signin-links">
        <Link href="/login">Back to sign in</Link>
      </p>
    </>
  );
}
