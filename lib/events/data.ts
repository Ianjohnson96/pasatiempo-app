import { createAdminClient } from "@/lib/supabase/admin";
import { allRows } from "@/lib/supabase/all-rows";
import { rowToEvent, rowToReg } from "./map";
import type { EventRec, Registration } from "./types";

// Read-side queries (server components call these). All run server-side through
// the service_role admin client — the browser never touches these tables.

export async function listEvents(): Promise<EventRec[]> {
  const supa = createAdminClient("events");
  const { data, error } = await supa
    .from("events")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(rowToEvent);
}

export async function getEvent(id: string): Promise<EventRec | null> {
  const supa = createAdminClient("events");
  const { data, error } = await supa
    .from("events")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ? rowToEvent(data) : null;
}

export async function getEventBySlug(slug: string): Promise<EventRec | null> {
  const supa = createAdminClient("events");
  const { data, error } = await supa
    .from("events")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  return data ? rowToEvent(data) : null;
}

export async function registrationsFor(
  eventId: string,
): Promise<Registration[]> {
  const supa = createAdminClient("events");
  const { data, error } = await supa
    .from("registrations")
    .select("*")
    .eq("event_id", eventId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(rowToReg);
}

/** Registrations for several events in one read (paged), by event id. */
export async function registrationsForEvents(
  eventIds: string[],
): Promise<Map<string, Registration[]>> {
  const out = new Map<string, Registration[]>(eventIds.map((id) => [id, []]));
  if (!eventIds.length) return out;
  const supa = createAdminClient("events");
  const { data, error } = await allRows((a, b) =>
    supa
      .from("registrations")
      .select("*")
      .in("event_id", eventIds)
      .order("created_at", { ascending: true })
      .order("id")
      .range(a, b),
  );
  if (error) throw new Error(error.message);
  for (const row of data) {
    const r = rowToReg(row);
    out.get(r.eventId)?.push(r);
  }
  return out;
}

/** How many registrations an event has, without reading them. */
export async function registrationCount(eventId: string): Promise<number> {
  const supa = createAdminClient("events");
  const { count, error } = await supa
    .from("registrations")
    .select("id", { count: "exact", head: true })
    .eq("event_id", eventId);
  if (error) throw error;
  return count ?? 0;
}

export * from "./seats";
