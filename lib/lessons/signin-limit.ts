// App-level cap on Lesson Book password guesses. Supabase sees the server's IP,
// not the visitor's, so its own limits can't protect the owner account. Pure:
// the caller passes the count of recent failed owner sign-ins it read.

export const SIGNIN_MAX_FAILURES = 10;
export const SIGNIN_WINDOW_MS = 15 * 60 * 1000;
export const TOO_MANY_TRIES = "Too many tries. Wait 15 minutes, or reset your password below.";

/** Whether an owner sign-in may be attempted. Fails closed if the count couldn't be read. */
export function canAttemptSignIn(a: { failedCount: number; readFailed: boolean }): boolean {
  if (a.readFailed) return false;
  return a.failedCount < SIGNIN_MAX_FAILURES;
}
