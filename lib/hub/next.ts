/** A same-site path to return to after signing in, or null. Rejects anything that could leave the site. */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  // Browsers drop tabs and newlines from URLs, so "/\t/evil.example" becomes "//evil.example".
  if (/[\u0000-\u001f\u007f]/.test(next)) return null;
  // Belt and braces: whatever the parser makes of it must stay on this site.
  try {
    if (new URL(next, "https://same.invalid").origin !== "https://same.invalid") return null;
  } catch {
    return null;
  }
  if (next === "/login" || next.startsWith("/login?") || next.startsWith("/login/")) return null;
  return next;
}
