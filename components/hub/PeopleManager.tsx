"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { APPS, type AppKey } from "@/lib/hub/apps";
import { addPerson, emailInvite, resetPassword, setAccess, setPersonFlags, signInLink, type Result } from "@/lib/hub/actions";

export interface PersonRow {
  email: string;
  name: string;
  isSuper: boolean;
  active: boolean;
  grants: Record<string, string>;
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
// Ticking an app starts at its everyday role (manager / staff); the top role is a deliberate choice.
const startRole = (a: AppKey) => APPS[a].roles[1] ?? APPS[a].roles[0];

// How a new person gets in. A copied link is the default: it needs no email set-up and no password to pass on.
type Login = "link" | "email" | "password" | "none";
const LOGIN_CHOICES: { value: Login; label: string }[] = [
  { value: "link", label: "Make a sign-in link to send them" },
  { value: "email", label: "Email them an invite" },
  { value: "password", label: "Set a starting password" },
  { value: "none", label: "Nothing — they already sign in" },
];

export default function PeopleManager({ me, isSuper, apps, rows }: { me: string; isSuper: boolean; apps: AppKey[]; rows: PersonRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwFor, setPwFor] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [linkBox, setLinkBox] = useState<{ who: string; link: string; reset: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const blank = { name: "", email: "", password: "", login: "link" as Login, grants: {} as Partial<Record<AppKey, string>> };
  const [form, setForm] = useState(blank);
  const setGrant = (a: AppKey, role: string | null) => {
    const grants = { ...form.grants };
    if (role) grants[a] = role;
    else delete grants[a];
    setForm({ ...form, grants });
  };
  const chosen = apps.filter((a) => form.grants[a]);

  function run(p: Promise<Result>, ok: string, after?: () => void) {
    start(async () => {
      const r = await p;
      setMsg(r.ok ? { ok: true, text: ok } : { ok: false, text: r.error });
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });
  }
  const label = (r: PersonRow) => r.name || r.email;

  /** Make a sign-in link (or send the invite email) and say so. `prefix` leads the message, e.g. "Pat is added." */
  async function sendLogin(email: string, who: string, how: "link" | "email", prefix = ""): Promise<void> {
    const lead = prefix ? prefix + " " : "";
    if (how === "link") {
      const r = await signInLink(email);
      if (!r.ok) return setMsg({ ok: false, text: lead + r.error });
      setCopied(false);
      setLinkBox({ who, link: r.link, reset: r.type === "recovery" });
      setMsg({ ok: true, text: `${lead}Sign-in link for ${who} is below. Copy it and send it to them.` });
    } else {
      const r = await emailInvite(email);
      if (!r.ok) return setMsg({ ok: false, text: lead + r.error });
      setMsg({
        ok: true,
        text: `${lead}${r.type === "invite" ? "Invite" : "Password reset email"} sent to ${email}. The link in it lets ${who} choose a password.`,
      });
    }
  }
  function login(r: PersonRow, how: "link" | "email") {
    if (how === "email" && !confirm(`Email ${label(r)} a sign-in link at ${r.email}?`)) return;
    setLinkBox(null);
    start(() => sendLogin(r.email, label(r), how));
  }
  async function copy() {
    if (!linkBox) return;
    try {
      await navigator.clipboard.writeText(linkBox.link);
      setCopied(true);
    } catch {
      setMsg({ ok: false, text: "Couldn't copy. Select the link and copy it yourself." });
    }
  }

  return (
    <>
      {msg && (
        <div className="notice" style={{ marginBottom: 14, borderColor: msg.ok ? undefined : "var(--danger)", color: msg.ok ? undefined : "var(--danger)" }}>
          {msg.text}
        </div>
      )}

      {linkBox && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>
            {linkBox.reset ? "Password reset link" : "Sign-in link"} for {linkBox.who}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input type="text" readOnly value={linkBox.link} onFocus={(e) => e.target.select()} aria-label={`Sign-in link for ${linkBox.who}`} style={{ flex: "1 1 320px", fontSize: 13 }} />
            <button className="btn small" type="button" onClick={copy}>
              {copied ? "Copied" : "Copy link"}
            </button>
            <button className="btn small secondary" type="button" onClick={() => setLinkBox(null)}>
              Done
            </button>
          </div>
          <div className="hint">
            Send it by text, Teams or email. It opens a page where they choose their password. It works once and expires after an hour, so make a
            new one if it&apos;s late. Don&apos;t open it yourself: it would sign you in as them.
          </div>
        </div>
      )}

      <div className="card" style={{ overflowX: "auto", padding: 0 }}>
        <table className="table" style={{ minWidth: 520 + apps.length * 150 }}>
          <thead>
            <tr>
              <th>Person</th>
              {apps.map((a) => (
                <th key={a}>{APPS[a].label}</th>
              ))}
              {isSuper && <th>Super admin</th>}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.email} style={{ opacity: r.active ? 1 : 0.55 }}>
                <td>
                  <div style={{ fontWeight: 600 }}>{r.name || "—"}</div>
                  <div className="muted" style={{ fontSize: 13 }}>{r.email}</div>
                  {!r.active && <span className="badge gray">removed</span>}
                </td>
                {apps.map((a) => (
                  <td key={a}>
                    {r.isSuper ? (
                      <span className="muted" style={{ fontSize: 13 }}>all (super admin)</span>
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <input
                          type="checkbox"
                          checked={!!r.grants[a]}
                          disabled={pending || !r.active || (r.email === me && !isSuper)}
                          aria-label={`${label(r)} can open the ${APPS[a].label}`}
                          onChange={(e) => {
                            if (e.target.checked) {
                              const role = startRole(a);
                              run(setAccess(r.email, a, role), `${label(r)} can now open the ${APPS[a].label} (${role}).`);
                            } else {
                              if (!confirm(`Take ${label(r)} out of the ${APPS[a].label}?`)) return;
                              run(setAccess(r.email, a, null), `${label(r)} no longer has the ${APPS[a].label}.`);
                            }
                          }}
                        />
                        {r.grants[a] && (
                          <select
                            value={r.grants[a]}
                            disabled={pending || !r.active || (r.email === me && !isSuper)}
                            aria-label={`${label(r)}'s role in the ${APPS[a].label}`}
                            style={{ width: "auto" }}
                            onChange={(e) => run(setAccess(r.email, a, e.target.value), `${label(r)} is now ${e.target.value} in the ${APPS[a].label}.`)}
                          >
                            {APPS[a].roles.map((role) => (
                              <option key={role} value={role}>
                                {cap(role)}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}
                  </td>
                ))}
                {isSuper && (
                  <td>
                    <input
                      type="checkbox"
                      checked={r.isSuper}
                      disabled={pending || r.email === me || !r.active}
                      aria-label={`${label(r)} is a super admin`}
                      onChange={(e) => {
                        const on = e.target.checked;
                        if (on && !confirm(`Make ${label(r)} a super admin? They'll be able to see and change every app and every person.`)) return;
                        run(setPersonFlags(r.email, { superAdmin: on }), on ? `${label(r)} is now a super admin.` : `${label(r)} is no longer a super admin.`);
                      }}
                    />
                  </td>
                )}
                <td style={{ whiteSpace: "nowrap" }}>
                  {pwFor === r.email ? (
                    <span style={{ display: "inline-flex", gap: 6 }}>
                      <input type="text" placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} style={{ width: 150 }} />
                      <button className="btn small" type="button" disabled={pending} onClick={() => run(resetPassword(r.email, pw), `New password set for ${label(r)}.`, () => { setPwFor(null); setPw(""); })}>
                        Save
                      </button>
                      <button className="btn small secondary" type="button" onClick={() => { setPwFor(null); setPw(""); }}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <>
                      {r.active && (!r.isSuper || isSuper) && (
                        <>
                          <button className="btn small secondary" type="button" disabled={pending} title="A one-time link to send them; they choose their own password" onClick={() => login(r, "link")}>
                            Copy sign-in link
                          </button>{" "}
                          <button className="btn small secondary" type="button" disabled={pending} title="Supabase emails them the link (needs custom SMTP)" onClick={() => login(r, "email")}>
                            Email invite
                          </button>{" "}
                          <button className="btn small secondary" type="button" onClick={() => setPwFor(r.email)}>
                            Set password
                          </button>
                        </>
                      )}{" "}
                      {isSuper && r.email !== me && (
                        <button
                          className="btn small secondary"
                          type="button"
                          disabled={pending}
                          onClick={() => {
                            if (r.active && !confirm(`Remove ${label(r)}? They won't be able to open any app until you restore them.`)) return;
                            run(setPersonFlags(r.email, { active: !r.active }), r.active ? `${label(r)} was removed from every app.` : `${label(r)} is back.`);
                          }}
                        >
                          {r.active ? "Remove" : "Restore"}
                        </button>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form
        className="card"
        style={{ marginTop: 18 }}
        onSubmit={(e) => {
          e.preventDefault();
          const names = chosen.map((a) => APPS[a].label);
          const who = form.name.trim() || form.email.trim();
          const email = form.email.trim().toLowerCase();
          const added = `${who} is added${names.length ? ` with ${names.join(", ").replace(/, ([^,]*)$/, " and $1")}` : ""}.`;
          const f = form;
          setLinkBox(null);
          start(async () => {
            const r = await addPerson({ email: f.email, name: f.name, grants: f.grants, password: f.login === "password" ? f.password : undefined });
            if (!r.ok) return setMsg({ ok: false, text: r.error });
            setForm(blank);
            router.refresh();
            if (f.login === "link" || f.login === "email") await sendLogin(email, who, f.login, added);
            else setMsg({ ok: true, text: f.login === "password" ? `${added} Give them the web address, their email and the password you set.` : added });
          });
        }}
      >
        <div className="section-title" style={{ marginTop: 0 }}>Add someone</div>
        <div className="row" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
          <div className="field">
            <label>Name</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div className="field">
            <label>Email</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </div>
          <div className="field">
            <label>How they&apos;ll sign in</label>
            <select value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value as Login })}>
              {LOGIN_CHOICES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <div className="hint">
              {form.login === "link" && "You'll get a link to copy and send. They choose their own password."}
              {form.login === "email" && "Supabase emails them a link. Needs custom SMTP set up in Supabase."}
              {form.login === "password" && "You pick it and tell them. They can change it later."}
              {form.login === "none" && "For people who already sign in to a Pasatiempo app."}
            </div>
          </div>
          {form.login === "password" && (
            <div className="field">
              <label>Starting password</label>
              <input type="text" minLength={8} required value={form.password} placeholder="8+ characters" onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
          )}
        </div>
        <div className="field">
          <label>Apps they can open</label>
          <div style={{ display: "grid", gap: 8 }}>
            {apps.map((a) => {
              const role = form.grants[a];
              return (
                <div key={a} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 12px" }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 190, margin: 0, fontWeight: 600 }}>
                    <input type="checkbox" checked={!!role} onChange={(e) => setGrant(a, e.target.checked ? startRole(a) : null)} />
                    {APPS[a].label}
                  </label>
                  {role && (
                    <>
                      <select value={role} aria-label={`Role in the ${APPS[a].label}`} onChange={(e) => setGrant(a, e.target.value)} style={{ width: "auto" }}>
                        {APPS[a].roles.map((r) => (
                          <option key={r} value={r}>
                            {cap(r)}
                          </option>
                        ))}
                      </select>
                      <span className="hint" style={{ margin: 0 }}>{(APPS[a].roleHelp as Record<string, string>)[role]}</span>
                    </>
                  )}
                </div>
              );
            })}
          </div>
          <div className="hint">Tick every app they use. Leave them all blank to add the person now and give access later.</div>
        </div>
        <button className="btn" type="submit" disabled={pending}>
          Add
        </button>
      </form>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="section-title" style={{ marginTop: 0 }}>What each role can do</div>
        {apps.map((a) => (
          <p key={a} style={{ margin: "6px 0" }}>
            <b>{APPS[a].label}:</b>{" "}
            {APPS[a].roles.map((role) => `${cap(role)} — ${(APPS[a].roleHelp as Record<string, string>)[role]}`).join(". ")}.
          </p>
        ))}
        {isSuper && (
          <p style={{ margin: "6px 0" }}>
            <b>Super admin:</b> every app at its top role, everyone&apos;s access, and the public-site switches.
          </p>
        )}
        <p className="muted" style={{ margin: "10px 0 0", fontSize: 13 }}>
          Caddies don&apos;t need an entry here. They sign in to the caddie portal with the QR code from the roster.
        </p>
      </div>
    </>
  );
}
