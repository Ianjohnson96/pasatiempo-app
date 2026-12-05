"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { safeNext } from "@/lib/hub/next";
import { signInErrorText } from "@/lib/hub/auth-messages";

// Staff sign-in for every Pasatiempo app, shown inside SignInShell. Signs in
// via Supabase Auth; each app then checks what this person may do there
// (lib/hub/access.ts).
export default function StaffLogin() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    let failure: string | null = null;
    try {
      const { error } = await createClient().auth.signInWithPassword({ email: email.trim(), password });
      if (error) failure = signInErrorText(error);
    } catch {
      failure = signInErrorText({ message: "network" });
    }
    if (failure) {
      setBusy(false);
      setError(failure);
      return;
    }
    router.push(safeNext(new URLSearchParams(window.location.search).get("next")) ?? "/admin");
    router.refresh();
  }

  return (
    <>
      <form onSubmit={onSubmit} className="signin-card">
        <label htmlFor="signin-email">Email</label>
        <input
          id="signin-email"
          type="email"
          autoComplete="username"
          inputMode="email"
          placeholder="you@pasatiempo.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          maxLength={320}
        />
        <label htmlFor="signin-password">Password</label>
        <input
          id="signin-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          maxLength={200}
        />
        {error && (
          <p className="signin-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="signin-btn" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="signin-links">
        <Link href="/forgot">Forgot your password?</Link>
      </p>
    </>
  );
}
