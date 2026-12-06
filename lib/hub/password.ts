"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createHubClient } from "@/lib/supabase/admin";
import { resolveOrigin } from "@/lib/caddie/origin";
import { signedInEmail } from "./access";
import { logActivity } from "./log";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Reset emails per address per hour: enough for a mistyped password or a lost
// email, too few to flood someone's inbox from the club's address.
const RESETS_PER_HOUR = 3;

/**
 * Email a password-reset link. Always answers the same way, so the form can't
 * be used to find out who has an account; the email only goes to people in
 * hub.people who are still active, at most RESETS_PER_HOUR times an hour.
 */
export async function requestPasswordReset(rawEmail: string): Promise<{ ok: true }> {
  const email = String(rawEmail ?? "").trim().toLowerCase().slice(0, 254);
  if (!EMAIL.test(email)) return { ok: true };
  const hub = createHubClient();
  const since = new Date(Date.now() - 3600_000).toISOString();
  const [{ data: person }, { count }] = await Promise.all([
    hub.from("people").select("active").eq("email", email).maybeSingle(),
    hub
      .from("activity")
      .select("id", { count: "exact", head: true })
      .eq("action", "password.reset_requested")
      .eq("target", email)
      .gte("at", since),
  ]);
  if (!person?.active) return { ok: true };
  if ((count ?? 0) >= RESETS_PER_HOUR) {
    await logActivity({ actor: null, app: "hub", action: "password.reset_throttled", target: email });
    return { ok: true };
  }
  const h = await headers();
  const origin = resolveOrigin({ configured: process.env.NEXT_PUBLIC_SITE_URL, host: h.get("x-forwarded-host") ?? h.get("host"), proto: h.get("x-forwarded-proto") });
  const supa = await createClient();
  // Sent in the request, not after it: with Supabase's default reset email the
  // link needs a cookie set here, in the browser that asked.
  const { error } = await supa.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/confirm?next=/account/password` });
  if (error) console.error(`Password reset email for ${email} failed: ${error.message}`);
  await logActivity({ actor: null, app: "hub", action: "password.reset_requested", target: email });
  return { ok: true };
}

/** Record that the signed-in person just changed their own password. */
export async function recordOwnPasswordChange(fromReset: boolean): Promise<void> {
  const email = await signedInEmail();
  if (email) await logActivity({ actor: email, app: "hub", action: fromReset ? "password.reset_done" : "password.changed", target: email });
}
