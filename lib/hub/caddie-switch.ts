// The Caddie Program's own on/off switch (hub.sites, key "caddie"). Pure
// pieces live here so they can be tested; the cached read is in sites.ts.

// Whole path segments, so "/caddies" is not caught. "/caddie/texts" (the terms
// page) stays reachable, as the STOP/opt-out text promises, and /api/caddie/sms
// is not matched at all so STOP replies keep working.
const PREFIXES = ["/caddie", "/admin/caddie"];
const ALWAYS_OPEN = "/caddie/texts";

export function caddieSwitchApplies(path: string): boolean {
  if (path === ALWAYS_OPEN || path.startsWith(ALWAYS_OPEN + "/")) return false;
  return PREFIXES.some((p) => path === p || path.startsWith(p + "/"));
}

/** Fails closed: on only with an explicit "on" row; no row or no read means off. */
export function caddieOnFrom(rows: { key: string; enabled: boolean }[] | null): boolean {
  return !!rows?.some((r) => r.key === "caddie" && r.enabled === true);
}
