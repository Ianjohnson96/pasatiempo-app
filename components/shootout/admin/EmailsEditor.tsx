"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { saveNotify, sendMatchEmails, sendShootoutTest } from "@/lib/shootout/actions";
import {
  cleanNotify,
  SHO_EMAIL_INFO,
  SHO_FILLS,
  SHO_PART_LABEL,
  SHO_PART_MAX,
  SHO_PARTS,
  sampleShootoutEmail,
  shoCopyFor,
  SHOOTOUT_EMAILS,
  shoUnknownFills,
  type ShoPart,
  type ShootoutEmailKind,
  type ShootoutNotify,
} from "@/lib/shootout/email";

// Shootout → Emails: what goes to the players on their own when a result is
// recorded, copies to the shop, and the words of each email with a preview
// beside them. A blank field means the standard wording.

const LONG: ShoPart[] = ["intro", "outro"];

export default function EmailsEditor({
  shootoutId,
  saved,
  bracketUrl,
  mailOn,
  me,
  teamCount,
  withEmail,
  toPlay,
  roundName,
}: {
  shootoutId: string;
  saved: ShootoutNotify;
  bracketUrl: string;
  mailOn: boolean;
  me: string;
  teamCount: number;
  withEmail: number;
  toPlay: number;
  roundName: string | null;
}) {
  const router = useRouter();
  const [n, setN] = useState<ShootoutNotify>(() => ({
    ...saved,
    words: Object.fromEntries(SHOOTOUT_EMAILS.map((k) => [k, shoCopyFor(k, saved.words)])),
  }));
  const [copyText, setCopyText] = useState(saved.copyTo.join(", "));
  const [kind, setKind] = useState<ShootoutEmailKind>("won");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const [confirmSend, setConfirmSend] = useState(false);
  const last = useRef<{ part: ShoPart; el: HTMLInputElement | HTMLTextAreaElement } | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  const draft = useMemo(() => ({ ...n, copyTo: copyText }), [n, copyText]);
  const checked = useMemo(() => cleanNotify(draft), [draft]);
  const fingerprint = (x: unknown) => {
    const c = cleanNotify(x);
    return JSON.stringify(c.ok ? c.value : x);
  };
  const [base, setBase] = useState(() => fingerprint(saved));
  const dirty = fingerprint(draft) !== base;
  const preview = useMemo(() => sampleShootoutEmail(kind, checked.ok ? checked.value : saved, bracketUrl), [kind, checked, saved, bracketUrl]);
  const info = SHO_EMAIL_INFO[kind];
  const words = { ...shoCopyFor(kind, {}), ...n.words[kind] };
  const edited = new Set(checked.ok ? Object.keys(checked.value.words) : []);

  function change(next: Partial<ShootoutNotify>) {
    setMsg(null);
    setN((x) => ({ ...x, ...next }));
  }
  function setPart(part: ShoPart, v: string) {
    change({ words: { ...n.words, [kind]: { ...words, [part]: v } } });
  }
  function insert(name: string) {
    const token = `{${name}}`;
    const t = last.current;
    if (!t) return setPart("intro", `${words.intro}${words.intro && !/\s$/.test(words.intro) ? " " : ""}${token}`);
    const v = words[t.part] ?? "";
    const a = t.el.selectionStart ?? v.length;
    const b = t.el.selectionEnd ?? v.length;
    setPart(t.part, (v.slice(0, a) + token + v.slice(b)).slice(0, SHO_PART_MAX[t.part]));
    requestAnimationFrame(() => {
      t.el.focus();
      t.el.setSelectionRange(a + token.length, a + token.length);
    });
  }

  function save() {
    start(async () => {
      const r = await saveNotify(shootoutId, draft);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setBase(fingerprint(draft));
      setMsg({ ok: true, text: "Saved. Emails from now on follow these settings." });
      router.refresh();
    });
  }
  function test() {
    start(async () => {
      const r = await sendShootoutTest(shootoutId, kind, draft);
      setMsg(r.ok ? { ok: true, text: `Sent a test of “${info.label}” to ${r.value.to}.` } : { ok: false, text: r.error });
    });
  }
  function sendMatches() {
    if (!confirmSend) return setConfirmSend(true);
    setConfirmSend(false);
    start(async () => {
      const r = await sendMatchEmails(shootoutId);
      setMsg(r.ok ? { ok: true, text: `Sent ${r.value.sent} emails for ${r.value.matches} matches.` } : { ok: false, text: r.error });
    });
  }
  function fit() {
    const doc = frame.current?.contentDocument;
    if (frame.current && doc?.body) frame.current.style.height = `${doc.documentElement.scrollHeight}px`;
  }

  const auto = n.auto;
  return (
    <div className="sho-mail">
      <section className="sho-panel">
        <h2>When a result is recorded</h2>
        <p className="lead">
          Emails go to the players listed on each team, at the addresses on the Teams tab ({withEmail} of {teamCount} teams have at least one). A corrected
          result doesn&apos;t send again.{!mailOn && " Email isn't set up on this site yet, so nothing goes out until it is."}
        </p>
        <label className="sho-switch">
          <input type="checkbox" checked={auto.won} onChange={(e) => change({ auto: { ...auto, won: e.target.checked } })} />
          <span>
            <b>Tell the winners</b>
            <span>Who they beat, the score, and who and when they play next.</span>
          </span>
        </label>
        <label className="sho-switch">
          <input type="checkbox" checked={auto.lost} onChange={(e) => change({ auto: { ...auto, lost: e.target.checked } })} />
          <span>
            <b>Tell the losers</b>
            <span>The result, and thanks for playing.</span>
          </span>
        </label>
        <label className="sho-switch">
          <input type="checkbox" checked={auto.opponent} onChange={(e) => change({ auto: { ...auto, opponent: e.target.checked } })} />
          <span>
            <b>Tell the team that&apos;s waiting</b>
            <span>Once a result decides who they play next.</span>
          </span>
        </label>
        <label className="sho-switch">
          <input type="checkbox" checked={n.shareContacts} onChange={(e) => change({ shareContacts: e.target.checked })} />
          <span>
            <b>Include the other team&apos;s email addresses</b>
            <span>In the emails that name a next match, so the two teams can set a time. Off, the emails only name them.</span>
          </span>
        </label>
        <div className="field" style={{ marginTop: 8 }}>
          <label htmlFor="sho-copy">Send a copy to</label>
          <input
            id="sho-copy"
            type="text"
            value={copyText}
            placeholder="golfshop@pasatiempo.com"
            onChange={(e) => {
              setMsg(null);
              setCopyText(e.target.value);
            }}
          />
          <p className="hint">Up to five addresses, separated by commas. Each gets one copy of each kind of email a result sends. Leave blank for none.</p>
        </div>
      </section>

      <section className="sho-panel">
        <h2>Send everyone their match</h2>
        <p className="lead">
          {toPlay
            ? `${toPlay} ${toPlay === 1 ? "match is" : "matches are"} waiting to be played${roundName ? ` in the ${roundName}` : ""}. Each team gets “Your match”: who they play and the deadline.`
            : "No matches are waiting to be played right now. Once both teams of a match are known, you can send them their match from here."}
        </p>
        <button type="button" className={`btn${confirmSend ? " danger" : ""}`} disabled={busy || !toPlay || !mailOn} onClick={sendMatches}>
          {confirmSend ? `Send to ${toPlay * 2} teams now?` : "Send match emails"}
        </button>
        {confirmSend && (
          <button type="button" className="btn secondary" style={{ marginLeft: 8 }} onClick={() => setConfirmSend(false)}>
            Not now
          </button>
        )}
        {dirty && <p className="hint">Save your changes first if you want them in these emails.</p>}
      </section>

      <section className="sho-panel">
        <h2>The words</h2>
        <p className="lead">The layout, the bracket button and the shop&apos;s contact line stay the same; change the words in each email here.</p>
        <div className="sho-segs" role="group" aria-label="Which email">
          {SHOOTOUT_EMAILS.map((k) => (
            <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>
              {SHO_EMAIL_INFO[k].label}
              {edited.has(k) && <span className="sho-mail-dot" aria-label="(changed)" />}
            </button>
          ))}
        </div>
        <div className="sho-mail-grid">
          <div>
            <p className="sho-mail-when">{info.when}</p>
            {SHO_PARTS.map((p) => {
              const v = words[p] ?? "";
              const def = info.defaults[p];
              const unknown = shoUnknownFills(kind, v);
              const props = {
                id: `sho-${p}`,
                value: v,
                maxLength: SHO_PART_MAX[p],
                placeholder: def || (p === "outro" ? "None. Add a line to close the email." : ""),
                onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setPart(p, e.target.value),
                onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => (last.current = { part: p, el: e.currentTarget }),
              };
              return (
                <div key={p} className="field">
                  <label htmlFor={`sho-${p}`}>
                    {SHO_PART_LABEL[p]}
                    {p === "outro" && <span className="opt"> (optional)</span>}
                    {v.trim() && v.trim() !== def && (
                      <button type="button" className="sho-linkbtn" onClick={() => setPart(p, def)}>
                        Use the standard wording
                      </button>
                    )}
                  </label>
                  {LONG.includes(p) ? <textarea rows={3} {...props} /> : <input type="text" {...props} />}
                  {unknown.length > 0 && (
                    <p className="hint err">
                      {unknown.map((u) => `{${u}}`).join(", ")} {unknown.length === 1 ? "isn't a fill-in" : "aren't fill-ins"} this email knows, so it will show
                      as typed.
                    </p>
                  )}
                </div>
              );
            })}
            <p className="sho-mail-fills-h">Fill-ins</p>
            <p className="hint">Tap one to put it where you&apos;re typing.</p>
            <ul className="sho-mail-fills">
              {info.fills.map((f) => (
                <li key={f}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(f)}>{`{${f}}`}</button>
                  <span>{SHO_FILLS[f]}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="sho-mail-preview">
            <div className="sho-mail-inbox">
              <b>{preview.subject}</b>
              <span>Preview with a made-up match</span>
            </div>
            <iframe ref={frame} title={`Preview of ${info.label}`} srcDoc={preview.html} sandbox="allow-same-origin" onLoad={fit} />
          </div>
        </div>
      </section>

      <div className="sho-savebar">
        <span className={`note${msg ? (msg.ok ? " ok" : " err") : !checked.ok ? " err" : ""}`} role="status">
          {msg ? msg.text : !checked.ok ? checked.error : dirty ? "Changes not saved yet." : "Emails are following these settings."}
        </span>
        <button
          type="button"
          className="btn secondary"
          disabled={busy || !mailOn}
          onClick={test}
          title={mailOn ? `Sends this email to ${me}` : "Email isn't set up yet"}
        >
          Send me a test
        </button>
        <button type="button" className="btn" disabled={busy || !dirty || !checked.ok} onClick={save}>
          {busy ? "Working…" : "Save"}
        </button>
      </div>
    </div>
  );
}
