import nodemailer, { type Transporter } from "nodemailer";

// Outgoing email for the app's own messages (Fix Me alerts and summary, report
// reminders). Plain SMTP, so any provider works. The club uses Resend:
//
//   SMTP_HOST=smtp.resend.com  SMTP_PORT=465  SMTP_USER=resend
//   SMTP_PASS=<Resend API key>  MAIL_FROM="Pasatiempo <noreply@pasatiempo.com>"
//
// MAIL_FROM must be on a domain verified in Resend (the app lives at
// app.pasatiempo.com; mail can come from pasatiempo.com). MAIL_FROM is
// required whenever SMTP_USER isn't itself an email address (with Resend it's
// the word "resend").
// Without these nothing is sent, and callers say so.

let transport: Transporter | null = null;

/** The From address: MAIL_FROM, else the SMTP user when that is an address (Microsoft 365 style). */
function fromAddress(): string | null {
  if (process.env.MAIL_FROM) return process.env.MAIL_FROM;
  return process.env.SMTP_USER?.includes("@") ? process.env.SMTP_USER : null;
}

export function mailConfigured(): boolean {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && fromAddress());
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
    await transporter().sendMail({ from: fromAddress()!, ...m });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
