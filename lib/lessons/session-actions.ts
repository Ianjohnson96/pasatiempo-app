"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { createHubClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/hub/log";
import { isLessonRecoveryLink } from "@/lib/hub/confirm-link";
import { sendMail } from "@/lib/mail";
import { getLessonViewer } from "./auth";
import { lessonBookClient } from "./db";
import { isLessonOwnerEmail, lessonAlias } from "./owner";
import { shouldSendLink } from "./link-cooldown";
import { lessonLinkOrigin } from "./link-origin";
import { SIGNIN_WINDOW_MS, TOO_MANY_TRIES, canAttemptSignIn } from "./signin-limit";

// The Lesson Book's own sign-in. It runs on its own Supabase session (cookie
// sb-lessons-auth) under an alias of the owner's address, so the Club Hub login
// opens nothing here. Passwords are never logged.

const MISMATCH = "That email and password don't match.";
const MAX_EMAIL = 320;
const MAX_PASSWORD = 200;

export async function signInToLessonBook(
  email: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  if (typeof email !== "string" || typeof password !== "string") return { ok: false, error: MISMATCH };
  if (!email || !password || email.length > MAX_EMAIL || password.length > MAX_PASSWORD) {
    return { ok: false, error: MISMATCH };
  }
  if (!isLessonOwnerEmail(email, process.env.LESSON_OWNER_EMAIL)) return { ok: false, error: MISMATCH };
  try {
    // Only the owner's address is counted: strangers typing other emails never
    // reach here, so they can't fill the counter and lock the owner out.
    const since = new Date(Date.now() - SIGNIN_WINDOW_MS).toISOString();
    const { count, error: countError } = await createHubClient()
      .from("activity")
      .select("*", { count: "exact", head: true })
      .eq("app", "lessons")
      .eq("action", "lessons.signin_failed")
      .gte("at", since);
    if (countError) console.error("Lesson Book sign-in: attempt count read failed:", countError.message);
    if (!canAttemptSignIn({ failedCount: count ?? 0, readFailed: !!countError || count === null })) {
      return { ok: false, error: TOO_MANY_TRIES };
    }

    const { error } = await (await lessonBookClient()).auth.signInWithPassword({
      email: lessonAlias(email),
      password,
    });
    if (error) {
      await logActivity({ actor: null, app: "lessons", action: "lessons.signin_failed" });
      return { ok: false, error: MISMATCH };
    }
    return { ok: true };
  } catch (e) {
    console.error("Lesson Book sign-in failed:", e instanceof Error ? e.message : "unknown error");
    return { ok: false, error: MISMATCH };
  }
}

/**
 * Email the owner a link to set the Lesson Book password. Always answers
 * `{ ok: true }` straight away; the owner check, the cooldown and the send all
 * run after the response, so neither the answer nor its timing shows whether
 * the address was the owner's.
 */
export async function requestLessonPasswordLink(email: string): Promise<{ ok: true }> {
  if (typeof email !== "string" || email.length > MAX_EMAIL) return { ok: true };
  const typed = email.trim();
  // Read the request's headers now; after() runs once the response is sent.
  const origin = await lessonLinkOrigin();
  after(() => sendLink(typed, origin));
  return { ok: true };
}

async function sendLink(typed: string, origin: string | null): Promise<void> {
  try {
    if (!isLessonOwnerEmail(typed, process.env.LESSON_OWNER_EMAIL)) return;
    if (!origin) {
      console.warn("Lesson Book password link not sent: no trusted site origin.");
      return;
    }
    const hub = createHubClient();
    const { data: last, error: readError } = await hub
      .from("activity")
      .select("at")
      .eq("app", "lessons")
      .eq("action", "lessons.password_link")
      .order("at", { ascending: false })
      .limit(1);
    if (readError) console.error("Lesson Book password link: cooldown read failed:", readError.message);
    const lastSentAt = (last?.[0]?.at as string | undefined) ?? null;
    if (!shouldSendLink({ lastSentAt, readFailed: !!readError, now: new Date() })) return;

    const { data, error } = await hub.auth.admin.generateLink({ type: "recovery", email: lessonAlias(typed) });
    const hashed = data?.properties?.hashed_token;
    if (error || !hashed) {
      console.error("Lesson Book password link: generateLink failed:", error?.message ?? "no token returned");
      return;
    }
    const url = `${origin}/lessons/auth/confirm?token_hash=${encodeURIComponent(hashed)}&type=recovery`;
    const failed = await sendMail({
      to: typed,
      subject: "Set your Lesson Book password",
      text: `Use this link to set your Lesson Book password:\n\n${url}\n\nIt works once. If you didn't ask for it, you can ignore this email.`,
      html: `<p>Use this link to set your Lesson Book password:</p><p><a href="${url}">Set your Lesson Book password</a></p><p>It works once. If you didn't ask for it, you can ignore this email.</p>`,
    });
    if (failed) {
      console.error("Lesson Book password link not sent:", failed);
      return;
    }
    await logActivity({ actor: null, app: "lessons", action: "lessons.password_link" });
  } catch (e) {
    console.error("Lesson Book password link failed:", e instanceof Error ? e.message : "unknown error");
  }
}

/**
 * The button on /lessons/auth/confirm. Uses the emailed one-time link only
 * when Ian presses it, so a mail scanner opening the link can't spend it
 * first; the session lands on the lesson cookie. The token is never logged.
 */
export async function confirmLessonLink(formData: FormData): Promise<void> {
  const tokenHash = formData.get("token_hash");
  const type = formData.get("type");
  if (typeof tokenHash !== "string" || typeof type !== "string" || !isLessonRecoveryLink(type, tokenHash)) {
    redirect("/lessons?link=expired");
  }
  let ok = false;
  try {
    const { error } = await (await lessonBookClient()).auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    ok = !error;
    if (error) console.error("Lesson Book link not accepted:", error.code ?? error.message);
  } catch (e) {
    console.error("Lesson Book link check failed:", e instanceof Error ? e.message : "unknown error");
  }
  redirect(ok ? "/lessons/password" : "/lessons?link=expired");
}

export async function setLessonPassword(password: string): Promise<{ ok: boolean; error?: string }> {
  if (typeof password !== "string" || password.length < 8) {
    return { ok: false, error: "Passwords need at least 8 characters." };
  }
  if (password.length > MAX_PASSWORD) return { ok: false, error: "That password is too long." };
  if (!(await getLessonViewer())) return { ok: false, error: "Sign in to the Lesson Book first." };
  const { error } = await (await lessonBookClient()).auth.updateUser({ password });
  if (error) return { ok: false, error: "Couldn't save that password. Try again." };
  return { ok: true };
}
