"use client";

import { useEffect, useRef, useState } from "react";
import { requestManageLinks } from "@/lib/events/actions";

// "Already signed up?" on the event page. Nobody can open an entry by typing
// an email: this only asks us to email that address a private link. The answer
// is the same whether or not an entry exists.
export default function FindMyEntry({
  slug,
  tournament = false,
}: {
  slug: string;
  tournament?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [limited, setLimited] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const [opened, setOpened] = useState(0);

  // The hero's "Manage your registration" link and the confirmation's buttons
  // open this panel, with the email filled in when they have it.
  useEffect(() => {
    const onManage = (e: Event) => {
      const em = (e as CustomEvent<{ email?: string }>).detail?.email ?? "";
      setOpen(true);
      if (em) setEmail(em);
      setOpened((n) => n + 1);
    };
    window.addEventListener("ep:manage", onManage);
    return () => window.removeEventListener("ep:manage", onManage);
  }, []);
  useEffect(() => {
    if (!opened) return;
    rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    emailRef.current?.focus({ preventScroll: true });
  }, [opened]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const res = await requestManageLinks(slug, email);
      setMessage(res.message);
      setLimited(!!res.limited);
    } catch {
      setMessage("Something went wrong. Please try again.");
    }
    setBusy(false);
  }

  if (!open) {
    return (
      <div className="manage-cta" ref={rootRef}>
        <div className="mc-text">
          <div className="mc-title">Already signed up?</div>
          <p>
            {tournament
              ? "Update your team's details or withdraw"
              : "Change your details or dates, or cancel"}{" "}
            &mdash; we&apos;ll email you a private link.
          </p>
        </div>
        <button className="btn secondary block mc-btn" onClick={() => setOpen(true)}>
          Find my entry
        </button>
      </div>
    );
  }

  return (
    <div className="card manage-open" style={{ marginTop: 22 }} ref={rootRef}>
      <div className="page-head" style={{ marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22 }}>Find my entry</h2>
          <div className="sub">
            Enter the email you signed up with and we&apos;ll send you a private link to
            change or cancel your entry.
          </div>
        </div>
        <span className="spacer" />
        <button className="btn ghost small" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>

      {message && (
        <div className={`notice ${limited ? "warn" : "ok"}`} role="status">
          {message}
        </div>
      )}

      <form onSubmit={send}>
        <div className="field" style={{ marginBottom: 10 }}>
          <label htmlFor="find-entry-email">Your email</label>
          <div className="row">
            <input
              id="find-entry-email"
              ref={emailRef}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              maxLength={320}
              required
            />
            <button className="btn" type="submit" disabled={busy} style={{ flex: "0 0 auto" }}>
              {busy ? "…" : "Send my link"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
