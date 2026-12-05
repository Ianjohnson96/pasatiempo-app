"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { saveEmailCopy, sendTestEmail } from "@/lib/maintenance/actions";
import {
  cleanOverrides,
  COPY_PARTS,
  copyFor,
  EDITABLE,
  EMAILS,
  FILL_INS,
  PART_LABEL,
  PART_MAX,
  unknownFills,
  type CopyPart,
  type EmailCopy,
  type EmailCopyOverrides,
  type EmailKind,
} from "@/lib/maintenance/email-copy";
import { sampleEmail } from "@/lib/maintenance/email-samples";

// Settings → Emails: admins change the words in each Fix Me email, with the
// email drawn beside them as they type. The layout (ticket, track, photo,
// footer) is fixed; only the words move. A blank field means the default.

type Drafts = Record<EmailKind, EmailCopy>;

const LONG: CopyPart[] = ["intro", "outro"];

function draftsFrom(saved: EmailCopyOverrides): Drafts {
  return Object.fromEntries(EDITABLE.map((k) => [k, copyFor(k, saved)])) as Drafts;
}

/** What would be stored: only the parts that differ from the default. */
function stored(d: Partial<Drafts> | EmailCopyOverrides): string {
  const c = cleanOverrides(d);
  return JSON.stringify(c.ok ? c.value : d);
}

export default function EmailEditor({ saved, site, mailOn, me }: { saved: EmailCopyOverrides; site: string; mailOn: boolean; me: string }) {
  const router = useRouter();
  const [kind, setKind] = useState<EmailKind>(EDITABLE[0]);
  const [drafts, setDrafts] = useState<Drafts>(() => draftsFrom(saved));
  const [base, setBase] = useState(() => stored(saved));
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const last = useRef<{ part: CopyPart; el: HTMLInputElement | HTMLTextAreaElement } | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  const info = EMAILS[kind];
  const words = drafts[kind];
  const dirty = stored(drafts) !== base;
  const editedKinds = useMemo(() => {
    const c = cleanOverrides(drafts);
    return new Set(c.ok ? Object.keys(c.value) : []);
  }, [drafts]);
  const thisEdited = editedKinds.has(kind);
  const mail = useMemo(() => sampleEmail(kind, drafts, site), [kind, drafts, site]);

  function setPart(part: CopyPart, value: string) {
    setMsg(null);
    setDrafts((d) => ({ ...d, [kind]: { ...d[kind], [part]: value } }));
  }

  function insert(name: string) {
    const token = `{${name}}`;
    const target = last.current;
    if (!target) return setPart("intro", `${words.intro}${words.intro && !/\s$/.test(words.intro) ? " " : ""}${token}`);
    const { el, part } = target;
    const v = words[part];
    const start = el.selectionStart ?? v.length;
    const end = el.selectionEnd ?? v.length;
    const next = v.slice(0, start) + token + v.slice(end);
    setPart(part, next.slice(0, PART_MAX[part]));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  function resetEmail() {
    setMsg(null);
    setDrafts((d) => ({ ...d, [kind]: { ...EMAILS[kind].defaults } }));
  }

  async function save() {
    setBusy("save");
    setMsg(null);
    const r = await saveEmailCopy(drafts);
    setBusy(null);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setBase(stored(drafts));
    setMsg({ ok: true, text: r.value.changed ? "Saved. Emails from now on use this wording." : "Saved. Every email is back to the standard wording." });
    router.refresh();
  }

  async function test() {
    setBusy("test");
    setMsg(null);
    const r = await sendTestEmail(kind, drafts);
    setBusy(null);
    setMsg(r.ok ? { ok: true, text: `Sent a test of “${info.label}” to ${r.value.to}.` } : { ok: false, text: r.error });
  }

  function fit() {
    const doc = frame.current?.contentDocument;
    if (frame.current && doc?.body) frame.current.style.height = `${doc.documentElement.scrollHeight}px`;
  }

  return (
    <div className="fx-mail-ed">
      <div className="fx-chips fx-mail-pick" role="group" aria-label="Which email">
        {EDITABLE.map((k) => (
          <button key={k} type="button" className="fx-chip" aria-pressed={k === kind} onClick={() => setKind(k)}>
            {EMAILS[k].label}
            {editedKinds.has(k) && <span className="fx-mail-dot" title="Wording changed" aria-label="(changed)" />}
          </button>
        ))}
      </div>

      <div className="fx-mail-grid">
        <section className="fx-card fx-mail-fields" aria-label={`${info.label} wording`}>
          <div className="fx-mail-when">
            <h2 className="fx-card-title">{info.label}</h2>
            <p>{info.when}</p>
          </div>

          {COPY_PARTS.map((part) => {
            const v = words[part];
            const unknown = unknownFills(kind, v);
            const def = info.defaults[part];
            const changed = v.trim() !== "" && v.trim() !== def;
            const props = {
              id: `mail-${part}`,
              value: v,
              maxLength: PART_MAX[part],
              placeholder: def || (part === "outro" ? "None. Add a line to close the email." : ""),
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setPart(part, e.target.value),
              onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => (last.current = { part, el: e.currentTarget }),
              "aria-describedby": unknown.length ? `mail-${part}-warn` : undefined,
            };
            return (
              <div key={part} className="fx-field">
                <div className="fx-mail-lab">
                  <label className="fx-label" htmlFor={`mail-${part}`}>
                    {PART_LABEL[part]}
                    {part === "outro" && <span className="opt"> (optional)</span>}
                  </label>
                  {changed && (
                    <button type="button" className="fx-linkbtn" onClick={() => setPart(part, def)}>
                      Use the standard wording
                    </button>
                  )}
                </div>
                {LONG.includes(part) ? <textarea rows={3} {...props} /> : <input type="text" {...props} />}
                {unknown.length > 0 && (
                  <p id={`mail-${part}-warn`} className="fx-mail-warn">
                    {unknown.map((u) => `{${u}}`).join(", ")} {unknown.length === 1 ? "isn't a fill-in" : "aren't fill-ins"} this email knows, so{" "}
                    {unknown.length === 1 ? "it" : "they"} will show exactly as typed.
                  </p>
                )}
              </div>
            );
          })}

          <div className="fx-mail-fills">
            <p className="fx-label">Fill-ins</p>
            <p className="fx-hint" style={{ margin: "0 0 10px" }}>
              Tap one to put it where you&apos;re typing. Each is swapped for the job&apos;s details when the email goes out.
            </p>
            <ul>
              {info.fills.map((f) => (
                <li key={f}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(f)}>
                    {`{${f}}`}
                  </button>
                  <span>{FILL_INS[f]}</span>
                </li>
              ))}
            </ul>
          </div>

          {thisEdited && (
            <button type="button" className="fx-linkbtn fx-mail-reset" onClick={resetEmail}>
              Put all of “{info.label}” back to the standard wording
            </button>
          )}
        </section>

        <section className="fx-mail-preview" aria-label="Preview" tabIndex={0}>
          <div className="fx-mail-inbox">
            <div className="from">Pasatiempo</div>
            <div className="subj">{mail.subject}</div>
            <div className="note">Preview with a made-up job</div>
          </div>
          <iframe ref={frame} title={`Preview of the ${info.label} email`} srcDoc={mail.html} sandbox="allow-same-origin" onLoad={fit} />
        </section>
      </div>

      <div className="fx-mail-bar">
        <div className="fx-mail-bar-inner">
          {msg ? (
            <span className={`fx-mail-msg ${msg.ok ? "ok" : "err"}`} role="status">
              {msg.text}
            </span>
          ) : (
            <span className="fx-mail-msg">{dirty ? "Changes not saved yet." : "Emails are using the wording shown."}</span>
          )}
          <span className="spacer" />
          <button
            type="button"
            className="fx-btn ghost"
            disabled={!!busy || !mailOn}
            onClick={test}
            title={mailOn ? `Sends this email, as it stands, to ${me}` : "Email isn't set up on this site yet"}
          >
            {busy === "test" ? "Sending…" : "Send me a test"}
          </button>
          <button type="button" className="fx-btn" disabled={!!busy || !dirty} onClick={save}>
            {busy === "save" ? "Saving…" : "Save wording"}
          </button>
        </div>
      </div>
    </div>
  );
}
