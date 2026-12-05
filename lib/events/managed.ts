// Decides what the private "manage your entry" page may show. Pure: the page
// loads the token's registration, that registration's event and the event for
// the URL's slug, and this says whether they fit together.

export function resolveManaged(a: {
  tokenRegId: string | null;
  reg: { event_id: string; status: string } | null;
  event: { id: string; slug: string } | null;
  slug: string;
}): "ok" | "bad-link" | "inactive" | "mismatch" {
  if (!a.tokenRegId) return "bad-link";
  if (!a.reg || a.reg.status === "cancelled" || !a.event) return "inactive";
  if (a.event.slug !== a.slug || a.reg.event_id !== a.event.id) return "mismatch";
  return "ok";
}
