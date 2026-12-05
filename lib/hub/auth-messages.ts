// Plain-English text for Supabase auth errors on the Club Hub's sign-in and
// password pages, so staff never see raw messages like "Invalid login
// credentials" or a database error.

export type AuthErrorLike = { code?: string; status?: number; message?: string } | null | undefined;

const RATE_LIMITED = new Set(["over_request_rate_limit", "over_email_send_rate_limit"]);

export function signInErrorText(err: AuthErrorLike): string {
  const code = err?.code ?? "";
  if (code === "invalid_credentials" || /invalid login credentials/i.test(err?.message ?? "")) {
    return "That email and password don't match. Try again, or reset your password below.";
  }
  if (code === "email_not_confirmed") {
    return "This sign-in isn't finished yet. Use the link in your invite email, or ask the person who runs your app.";
  }
  if (err?.status === 429 || RATE_LIMITED.has(code)) {
    return "Too many tries. Wait a few minutes, then try again.";
  }
  if (err && !err.status && !code) {
    return "Couldn't reach the club's server. Check your connection and try again.";
  }
  return "Couldn't sign you in. Try again, or reset your password below.";
}

export function passwordErrorText(err: AuthErrorLike): string {
  const code = err?.code ?? "";
  if (code === "same_password") return "That's your current password. Choose a new one.";
  if (code === "weak_password") return "Choose a longer password, one that's harder to guess.";
  if (code === "session_not_found" || code === "session_expired" || err?.status === 401 || err?.status === 403) {
    return "Your sign-in has run out. Please sign in again, or ask for a new reset link.";
  }
  if (err?.status === 429 || RATE_LIMITED.has(code)) return "Too many tries. Wait a few minutes, then try again.";
  return "Couldn't save your password. Try again in a moment.";
}
