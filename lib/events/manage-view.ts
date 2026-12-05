// What the private manage page shows, from the link's state and whether the
// event named in the URL still exists. Pure. A deleted event takes its
// registrations with it, so "inactive" can arrive with no event at all.

export type ManageView = {
  show: "entry" | "inactive" | "bad-link";
  /** Where the notice's link goes: the event page, the events list, or nowhere. */
  backTo: "event" | "events" | null;
};

export function manageView(
  state: "ok" | "bad-link" | "inactive" | "mismatch",
  hasEvent: boolean,
): ManageView {
  if (state === "inactive") return { show: "inactive", backTo: hasEvent ? "event" : "events" };
  if (state === "ok" && hasEvent) return { show: "entry", backTo: "event" };
  return { show: "bad-link", backTo: hasEvent ? "event" : null };
}
