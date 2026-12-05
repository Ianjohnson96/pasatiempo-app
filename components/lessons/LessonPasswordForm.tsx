"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { setLessonPassword } from "@/lib/lessons/session-actions";

export default function LessonPasswordForm() {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setError("Passwords need at least 8 characters.");
    if (pw !== pw2) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    const res = await setLessonPassword(pw);
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Couldn't save that password.");
    router.push("/lessons");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="card" style={{ padding: 20 }}>
      <h1 className="section-title" style={{ marginTop: 0 }}>Set your Lesson Book password</h1>
      <label style={{ display: "block", marginBottom: 12 }}>
        <div className="empty">New password</div>
        <input className="field" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required maxLength={200} />
      </label>
      <label style={{ display: "block", marginBottom: 16 }}>
        <div className="empty">Type it again</div>
        <input className="field" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required maxLength={200} />
      </label>
      {error && <p role="alert" style={{ color: "var(--danger)", marginTop: 0 }}>{error}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
    </form>
  );
}
