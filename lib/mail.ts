import nodemailer, { type Transporter } from "nodemailer";

// Outgoing email for the app's own messages (Fix Me alerts and summary, report
// reminders, caddie and event emails). Two ways, in this order:
//
// 1. Resend's API (the club's sender). Connect Resend to the Vercel project
//    (Vercel → Integrations → Resend), which sets RESEND_API_KEY, or add the
//    key by hand. From defaults to "Pasatiempo <noreply@app.pasatiempo.com>";
//    override with MAIL_FROM. The from domain must be verified in Resend:
//    app.pasatiempo.com is (verified 2026-12-04), so send from @app.pasatiempo.com.
//
// 2. Plain SMTP, any provider (e.g. Microsoft 365):
//      SMTP_HOST  SMTP_PORT (587)  SMTP_USER  SMTP_PASS  MAIL_FROM
//    MAIL_FROM is required when SMTP_USER isn't itself an email address.
//
// With neither, nothing is sent, and callers say so.

let transport: Transporter | null = null;

export const DEFAULT_FROM = "Pasatiempo <noreply@app.pasatiempo.com>";

const resendOn = () => !!process.env.RESEND_API_KEY;

/** The From address: MAIL_FROM; with Resend, the club default; with SMTP, the SMTP user when that is an address. */
function fromAddress(): string | null {
  if (process.env.MAIL_FROM) return process.env.MAIL_FROM;
  if (resendOn()) return DEFAULT_FROM;
  return process.env.SMTP_USER?.includes("@") ? process.env.SMTP_USER : null;
}

export function mailConfigured(): boolean {
  if (resendOn()) return true;
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && fromAddress());
}

/** Which sender is in use, for settings pages. */
export function mailProvider(): "resend" | "smtp" | null {
  return resendOn() ? "resend" : mailConfigured() ? "smtp" : null;
}

// Resend allows 2 requests a second for the whole account; past that it
// answers 429 and the email is lost. Alerts go to several people at once
// (Fix Me sends them in parallel), so sends from this server are spaced out
// and a 429 is waited out and tried again.
const RESEND_GAP_MS = 550;
const RESEND_TRIES = 4;
let nextResendSlot = 0;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Wait for this send's turn: at most one Resend request every RESEND_GAP_MS. */
async function resendTurn(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextResendSlot);
  nextResendSlot = at + RESEND_GAP_MS;
  if (at > now) await wait(at - now);
}

/** Send through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email). */
async function sendWithResend(m: Mail, from: string): Promise<string | null> {
  for (let attempt = 1; ; attempt++) {
    await resendTurn();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15_000); // a slow API must not stall a registration
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
        signal: ctrl.signal,
      });
      if (res.ok) return null;
      if (res.status === 429 && attempt < RESEND_TRIES) {
        const after = Number(res.headers.get("retry-after"));
        await wait(Number.isFinite(after) && after > 0 ? Math.min(after, 5) * 1000 : 1000 * attempt);
        continue;
      }
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      return `Resend refused the email (${res.status})${body?.message ? `: ${body.message}` : ""}`;
    } finally {
      clearTimeout(timer);
    }
  }
}

function transporter(): Transporter {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 587);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465, // 587 upgrades with STARTTLS
      requireTLS: port === 587, // the usual submission port: refuse to send the password unencrypted
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      // A hung SMTP server must not stall a registration for minutes.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transport;
}

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Send one message. Returns an error message, or null when it went. */
export async function sendMail(m: Mail): Promise<string | null> {
  if (!mailConfigured()) return "Email isn't set up.";
  try {
    if (resendOn()) return await sendWithResend(m, fromAddress()!);
    await transporter().sendMail({ from: fromAddress()!, ...m });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
