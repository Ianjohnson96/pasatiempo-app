// Server-side loader for the private manage page. Kept out of actions.ts on
// purpose: every export there is a public endpoint, and this returns an
// entry's details to whoever holds a valid link. Import it only from server
// components.

import { createAdminClient } from "@/lib/supabase/admin";
import type { MyRegistration } from "./actions";
import { formatSlot } from "./format";
import { verifyManageToken } from "./manage-link";
import { publicEvent, rowToEvent, rowToReg } from "./map";
import { resolveManaged } from "./managed";
import type { EventRec } from "./types";

export async function loadManaged(
  token: string,
  slug: string,
): Promise<{
  state: ReturnType<typeof resolveManaged>;
  event?: EventRec;
  registration?: MyRegistration;
}> {
  const tokenRegId = verifyManageToken(String(token ?? ""), process.env.EVENTS_LINK_SECRET ?? "");
  if (!tokenRegId) return { state: "bad-link" };

  const supa = createAdminClient("events");
  const { data: regRow, error: regErr } = await supa
    .from("registrations")
    .select("*")
    .eq("id", tokenRegId)
    .maybeSingle();
  if (regErr) console.error("loadManaged: entry lookup failed:", regErr.message);
  const reg = regRow ? rowToReg(regRow) : null;

  // The entry's own event, so a link can never be read against another one.
  const { data: evRow, error: evErr } = reg
    ? await supa.from("events").select("*").eq("id", reg.eventId).maybeSingle()
    : { data: null, error: null };
  if (evErr) console.error("loadManaged: event lookup failed:", evErr.message);
  const ev = evRow ? rowToEvent(evRow) : null;

  const state = resolveManaged({
    tokenRegId,
    reg: reg ? { event_id: reg.eventId, status: reg.status } : null,
    event: ev ? { id: ev.id, slug: ev.slug } : null,
    slug,
  });
  if (state !== "ok" || !reg || !ev) return { state };

  return {
    state,
    event: publicEvent(ev),
    registration: {
      id: reg.id,
      name: reg.name,
      status: reg.status,
      partySize: reg.partySize,
      slots: reg.slotIds
        .map((id) => ev.slots.find((s) => s.id === id))
        .filter((s): s is NonNullable<typeof s> => !!s)
        .map((s) => ({ id: s.id, label: formatSlot(s) })),
      phone: reg.phone,
      guestNames: reg.guestNames,
      slotIds: reg.slotIds,
      answers: reg.answers,
      players: reg.players,
    },
  };
}
