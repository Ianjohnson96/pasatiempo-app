"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { recordOwnPasswordChange } from "@/lib/hub/password";
import { passwordErrorText } from "@/lib/hub/auth-messages";

// Set or change a Club Hub password, shown inside SignInShell (the page gives
// the title).
export default function PasswordForm({ email, fromReset }: { email: string; fromReset: boolean }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setMsg({ ok: false, text: "Use at least 8 characters." });
    if (pw !== pw2) return setMsg({ ok: false, text: "The two passwords don't match." });
    setBusy(true);
    let error: Parameters<typeof passwordErrorText>[0] = null;
    try {
      ({ error } = await createClient().auth.updateUser({ password: pw }));
    } catch {
      error = { message: "network" };
    }
    setBusy(false);
    if (error) return setMsg({ ok: false, text: passwordErrorText(error) });
    await recordOwnPasswordChange(fromReset);
    setPw("");
    setPw2("");
    setMsg({ ok: true, text: "Password changed. Use it next time you sign in." });
  }

  return (
    <>
      <form onSubmit={onSubmit} className="signin-card">
        <p className="signin-lead">Signed in as {email}</p>
        <label htmlFor="pw-new">New password</label>
        <input id="pw-new" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required maxLength={200} />
        <label htmlFor="pw-again">Type it again</label>
        <input id="pw-again" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required maxLength={200} />
        {msg && (
          <p className={msg.ok ? "signin-ok" : "signin-error"} role={msg.ok ? "status" : "alert"}>
            {msg.text}
          </p>
        )}
        <button type="submit" className="signin-btn" disabled={busy}>
          {busy ? "Saving…" : "Save password"}
        </button>
      </form>
      <p className="signin-links">
        <Link href="/admin">Go to the Club Hub</Link>
      </p>
    </>
  );
}
