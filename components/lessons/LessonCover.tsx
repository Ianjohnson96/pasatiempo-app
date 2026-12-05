"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { requestLessonPasswordLink, signInToLessonBook } from "@/lib/lessons/session-actions";

// The Lesson Book's front door: its own sign-in, separate from the Club Hub.
export default function LessonCover({ expired }: { expired?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [linkSent, setLinkSent] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await signInToLessonBook(email, password);
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "That email and password don't match.");
    router.refresh();
  }

  async function onForgot() {
    setBusy(true);
    await requestLessonPasswordLink(email);
    setBusy(false);
    setLinkSent(true);
  }

  return (
    <main className="container" style={{ maxWidth: 420, paddingTop: 32, textAlign: "center" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/pasatiempo-logo-1929.png" alt="Pasatiempo, 1929" width={92} height={160} style={{ height: 160, width: "auto" }} />
      <h1 style={{ marginTop: 12 }}>Lesson Book</h1>
      {expired && (
        <p role="alert" style={{ color: "var(--danger)" }}>
          That link has expired or was already used. Ask for a new one below.
        </p>
      )}
      <form onSubmit={onSubmit} className="card" style={{ padding: 20, textAlign: "left" }}>
        <label style={{ display: "block", marginBottom: 12 }}>
          <div className="empty">Email</div>
          <input className="field" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={320} />
        </label>
        <label style={{ display: "block", marginBottom: 16 }}>
          <div className="empty">Password</div>
          <input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required maxLength={200} />
        </label>
        {error && <p role="alert" style={{ color: "var(--danger)", marginTop: 0 }}>{error}</p>}
        <button className="btn" type="submit" disabled={busy} style={{ width: "100%" }}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <p className="empty" style={{ fontSize: 13, marginBottom: 0 }}>
          Uses your club email with your Lesson Book password, not your Club Hub password.
        </p>
      </form>
      <p style={{ marginTop: 16 }}>
        {linkSent ? (
          <span className="empty" role="status">
            If that&apos;s the Lesson Book&apos;s email, a link is on its way.
          </span>
        ) : (
          <button type="button" className="btn ghost small" onClick={onForgot} disabled={busy || !email.trim()}>
            Forgot or never set your password?
          </button>
        )}
      </p>
      {!linkSent && (
        <p className="empty" style={{ fontSize: 13 }}>
          Type your email above first.
        </p>
      )}
    </main>
  );
}
