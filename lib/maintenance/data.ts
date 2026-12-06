import { createAdminClient, createHubClient } from "@/lib/supabase/admin";
import { pacificToday } from "@/lib/merch/schedule";
import { places } from "./queue";
import { compareWorkOrders, isOverdue } from "./rules";
import type { RepeatRule } from "./schedule";
export { toSchedule };
import type { AreaUse } from "./areas";
import type { Area, AreaGroup, Category, Department, Item, MxPerson, MxRole, Photo, Priority, Schedule, Status, Vendor, WoEvent, WorkOrder } from "./types";

// Reads for Fix Me. Everything goes through the service-role
// client pinned to the `maintenance` schema (supabase/migration-maintenance.sql);
// who may see and do what is decided in lib/hub/access.ts and ./rules.ts.

export const PHOTO_BUCKET = "maintenance-photos";
/** Signed photo links last an hour: long enough to read a job, short enough not to leak. */
const SIGNED_SECONDS = 3600;

export function db() {
  return createAdminClient("maintenance");
}

export function clubToday(): string {
  return pacificToday();
}

type Row = Record<string, unknown>;
const s = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

function joined(r: Row, key: string): Row | null {
  const v = r[key];
  if (Array.isArray(v)) return (v[0] as Row) ?? null;
  return (v as Row) ?? null;
}

const WO_SELECT = "*, area:areas(name, department), item:items(name), vendor:vendors(name)";
/** Equipment with its area and its vendor from the directory. */
const ITEM_SELECT = "*, area:areas(name), vendor:vendors(id, name, phone, email)";

export function toWorkOrder(r: Row): WorkOrder {
  const area = joined(r, "area");
  const item = joined(r, "item");
  const vendor = joined(r, "vendor");
  return {
    id: String(r.id),
    number: Number(r.number),
    title: String(r.title),
    details: s(r.details),
    areaId: s(r.area_id),
    areaName: area ? s(area.name) : null,
    department: area ? ((area.department as Department) ?? null) : null,
    spot: s(r.spot),
    itemId: s(r.item_id),
    itemName: item ? s(item.name) : null,
    vendorId: s(r.vendor_id),
    vendorName: vendor ? s(vendor.name) : null,
    priority: r.priority as Priority,
    status: r.status as Status,
    holdReason: s(r.hold_reason),
    expectedOn: s(r.expected_on),
    assignee: s(r.assignee_email),
    reportedBy: String(r.reported_by),
    dueOn: s(r.due_on),
    timingNote: s(r.timing_note),
    seenAt: s(r.seen_at),
    seenBy: s(r.seen_by),
    scheduleId: s(r.schedule_id),
    scheduledFor: s(r.scheduled_for),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    startedAt: s(r.started_at),
    doneAt: s(r.done_at),
    queuePos: r.queue_pos == null ? null : Number(r.queue_pos),
  };
}

function toItem(r: Row): Item {
  const area = joined(r, "area");
  // A vendor from the directory wins; items from before it keep their typed-in vendor.
  const v = joined(r, "vendor");
  return {
    id: String(r.id),
    name: String(r.name),
    areaId: s(r.area_id),
    areaName: area ? s(area.name) : null,
    category: r.category as Category,
    tag: s(r.tag),
    make: s(r.make),
    model: s(r.model),
    serial: s(r.serial),
    purchasedOn: s(r.purchased_on),
    warrantyEndsOn: s(r.warranty_ends_on),
    warrantyNotes: s(r.warranty_notes),
    vendorId: v ? s(v.id) : null,
    vendorName: v ? s(v.name) : s(r.vendor_name),
    vendorPhone: v ? s(v.phone) : s(r.vendor_phone),
    vendorEmail: v ? s(v.email) : s(r.vendor_email),
    notes: s(r.notes),
    active: r.active !== false,
  };
}

function toSchedule(r: Row): Schedule {
  const area = joined(r, "area");
  const item = joined(r, "item");
  return {
    id: String(r.id),
    title: String(r.title),
    details: s(r.details),
    areaId: s(r.area_id),
    areaName: area ? s(area.name) : null,
    itemId: s(r.item_id),
    itemName: item ? s(item.name) : null,
    priority: r.priority as Priority,
    assignee: s(r.assignee_email),
    rule: (r.rule ?? { freq: "month", every: 1, basis: "calendar" }) as RepeatRule,
    startOn: String(r.start_on),
    leadDays: Number(r.lead_days),
    nextDueOn: s(r.next_due_on),
    lastCreatedOn: s(r.last_created_on),
    active: r.active !== false,
  };
}

/** Signed links for private photos, in one round trip. Missing ones come back null. */
export async function signPaths(paths: string[], seconds = SIGNED_SECONDS): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  if (!paths.length) return out;
  const { data } = await db().storage.from(PHOTO_BUCKET).createSignedUrls(paths, seconds);
  for (const d of data ?? []) if (d.path) out.set(d.path, d.signedUrl ?? null);
  return out;
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

/** Everyone who can use Fix Me: granted people plus super admins (as admin). */
export async function listPeople(): Promise<MxPerson[]> {
  const hub = createHubClient();
  const [{ data: grants }, { data: supers }] = await Promise.all([
    hub.from("access").select("email, role").eq("app", "maintenance"),
    hub.from("people").select("email, name, active").eq("super_admin", true),
  ]);
  const emails = [...new Set((grants ?? []).map((g) => String(g.email)))];
  const { data: people } = emails.length ? await hub.from("people").select("email, name, active").in("email", emails) : { data: [] as Row[] };
  const byEmail = new Map((people ?? []).map((p) => [String(p.email), p as Row]));
  const out = new Map<string, MxPerson>();
  for (const g of grants ?? []) {
    const p = byEmail.get(String(g.email));
    if (p && p.active === false) continue;
    out.set(String(g.email), { email: String(g.email), name: String(p?.name ?? ""), role: g.role as MxRole });
  }
  for (const p of supers ?? []) {
    if (p.active === false) continue;
    out.set(String(p.email), { email: String(p.email), name: String(p.name ?? ""), role: "admin" });
  }
  return [...out.values()].sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
}

// ---------------------------------------------------------------------------
// Areas
// ---------------------------------------------------------------------------

export async function listAreas(includeInactive = false): Promise<Area[]> {
  let q = db().from("areas").select("*, grp:departments(label, sort)").order("sort").order("name");
  if (!includeInactive) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((r) => {
    const g = (Array.isArray(r.grp) ? r.grp[0] : r.grp) as { label?: string; sort?: number } | null;
    return {
      id: String(r.id),
      name: String(r.name),
      department: String(r.department) as Department,
      group: String(g?.label ?? r.department),
      groupSort: Number(g?.sort ?? 0),
      sort: Number(r.sort),
      active: r.active !== false,
    };
  });
}

/** Every group of areas, empty ones included (Settings → Areas). */
export async function listGroups(): Promise<AreaGroup[]> {
  const { data, error } = await db().from("departments").select("key, label, sort").order("sort").order("label");
  if (error) throw error;
  return (data ?? []).map((r) => ({ key: String(r.key), label: String(r.label), sort: Number(r.sort) }));
}

/** How many jobs, pieces of equipment and recurring jobs point at each area. */
export async function areaUse(): Promise<Record<string, AreaUse>> {
  const [jobs, items, schedules] = await Promise.all(
    (["work_orders", "items", "schedules"] as const).map(async (t) => {
      const { data, error } = await db().from(t).select("area_id").not("area_id", "is", null);
      if (error) throw error;
      return (data ?? []).map((r) => String(r.area_id));
    }),
  );
  const out: Record<string, AreaUse> = {};
  const bump = (id: string, k: keyof AreaUse) => {
    out[id] ??= { jobs: 0, items: 0, schedules: 0 };
    out[id][k] += 1;
  };
  jobs.forEach((id) => bump(id, "jobs"));
  items.forEach((id) => bump(id, "items"));
  schedules.forEach((id) => bump(id, "schedules"));
  return out;
}

// ---------------------------------------------------------------------------
// Work orders
// ---------------------------------------------------------------------------

/** First photo of each work order, signed, for list thumbnails. */
async function attachThumbs(list: WorkOrder[]): Promise<WorkOrder[]> {
  if (!list.length) return list;
  const { data } = await db()
    .from("photos")
    .select("work_order_id, path, created_at")
    .in(
      "work_order_id",
      list.map((w) => w.id),
    )
    .order("created_at");
  const first = new Map<string, string>();
  const count = new Map<string, number>();
  for (const p of data ?? []) {
    const id = String(p.work_order_id);
    if (!first.has(id)) first.set(id, String(p.path));
    count.set(id, (count.get(id) ?? 0) + 1);
  }
  const urls = await signPaths([...first.values()]);
  return list.map((w) => ({
    ...w,
    thumb: first.has(w.id) ? (urls.get(first.get(w.id)!) ?? null) : null,
    photoCount: count.get(w.id) ?? 0,
  }));
}

/**
 * The list every screen starts from: all open work plus what closed in the
 * last 60 days (older closed work is on each item's history).
 */
export async function listWorkOrders(opts: { closedDays?: number } = {}): Promise<WorkOrder[]> {
  const since = new Date(Date.now() - (opts.closedDays ?? 60) * 86400000).toISOString();
  const { data, error } = await db()
    .from("work_orders")
    .select(WO_SELECT)
    .or(`status.in.(open,in_progress,on_hold),updated_at.gte.${since}`)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  const list = (data ?? []).map(toWorkOrder).sort(compareWorkOrders(clubToday()));
  const place = places(list);
  for (const w of list) w.queuePlace = place.get(w.id) ?? null;
  return attachThumbs(list);
}

/** One job's place in the team's queue: how many active queued jobs are ahead of it, plus one. */
async function placeOf(wo: WorkOrder): Promise<number | null> {
  if (wo.queuePos == null || wo.status !== "open") return null;
  const { count } = await db()
    .from("work_orders")
    .select("id", { count: "exact", head: true })
    .eq("status", "open")
    .not("queue_pos", "is", null)
    .lt("queue_pos", wo.queuePos);
  return (count ?? 0) + 1;
}

export interface WorkOrderDetail {
  wo: WorkOrder;
  events: WoEvent[];
  photos: Photo[];
  watchers: string[];
}

/** One work order by id or by its number (#1042), with its thread and photos. */
export async function getWorkOrder(idOrNumber: string): Promise<WorkOrderDetail | null> {
  const byNumber = /^\d+$/.test(idOrNumber);
  if (!byNumber && !/^[0-9a-f-]{36}$/i.test(idOrNumber)) return null;
  const { data: r, error } = await db()
    .from("work_orders")
    .select(WO_SELECT)
    .eq(byNumber ? "number" : "id", byNumber ? Number(idOrNumber) : idOrNumber)
    .maybeSingle();
  if (error) throw error;
  if (!r) return null;
  const wo = toWorkOrder(r);
  wo.queuePlace = await placeOf(wo);
  const [{ data: ev }, { data: ph }, { data: wa }] = await Promise.all([
    db().from("events").select("*").eq("work_order_id", wo.id).order("created_at"),
    db().from("photos").select("*").eq("work_order_id", wo.id).order("created_at"),
    db().from("watchers").select("email").eq("work_order_id", wo.id),
  ]);
  const urls = await signPaths((ph ?? []).map((p) => String(p.path)));
  const photos: Photo[] = (ph ?? []).map((p) => ({
    id: String(p.id),
    path: String(p.path),
    url: urls.get(String(p.path)) ?? null,
    eventId: s(p.event_id),
    width: p.width == null ? null : Number(p.width),
    height: p.height == null ? null : Number(p.height),
    createdAt: String(p.created_at),
  }));
  const events: WoEvent[] = (ev ?? []).map((e) => ({
    id: String(e.id),
    kind: e.kind as WoEvent["kind"],
    actor: s(e.actor),
    body: s(e.body),
    fromValue: s(e.from_value),
    toValue: s(e.to_value),
    createdAt: String(e.created_at),
    photos: photos.filter((p) => p.eventId === e.id),
  }));
  return {
    wo: { ...wo, photoCount: photos.length, thumb: photos[0]?.url ?? null },
    events,
    photos,
    watchers: (wa ?? []).map((w) => String(w.email)),
  };
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

export async function listItems(): Promise<Item[]> {
  const [{ data, error }, { data: open }] = await Promise.all([
    db().from("items").select(ITEM_SELECT).eq("active", true).order("name"),
    db().from("work_orders").select("item_id").in("status", ["open", "in_progress", "on_hold"]).not("item_id", "is", null),
  ]);
  if (error) throw error;
  const counts = new Map<string, number>();
  for (const o of open ?? []) counts.set(String(o.item_id), (counts.get(String(o.item_id)) ?? 0) + 1);
  return (data ?? []).map((r) => ({ ...toItem(r), openCount: counts.get(String(r.id)) ?? 0 }));
}

export async function getItem(id: string): Promise<{ item: Item; history: WorkOrder[] } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await db().from("items").select(ITEM_SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { data: h } = await db().from("work_orders").select(WO_SELECT).eq("item_id", id).order("created_at", { ascending: false }).limit(200);
  return { item: toItem(data), history: await attachThumbs((h ?? []).map(toWorkOrder)) };
}

// ---------------------------------------------------------------------------
// Reports (round 4)
// ---------------------------------------------------------------------------

/** Every job that touches a period: made on or after `from`, fixed on or after it, or still open. From UTC midnight, a few hours early in club time; reports.ts trims to club days. */
export async function listReportJobs(from: string): Promise<WorkOrder[]> {
  const since = `${from}T00:00:00Z`; // midnight UTC is the evening before in California: early enough
  const { data, error } = await db()
    .from("work_orders")
    .select(WO_SELECT)
    .or(`created_at.gte.${since},done_at.gte.${since},status.in.(open,in_progress,on_hold)`)
    .order("created_at")
    .limit(5000);
  if (error) throw error;
  return (data ?? []).map(toWorkOrder);
}

// ---------------------------------------------------------------------------
// Vendors (round 4)
// ---------------------------------------------------------------------------

export function toVendor(r: Row): Vendor {
  return {
    id: String(r.id),
    name: String(r.name),
    trade: s(r.trade),
    contactName: s(r.contact_name),
    phone: s(r.phone),
    email: s(r.email),
    website: s(r.website),
    accountNo: s(r.account_no),
    notes: s(r.notes),
    active: r.active !== false,
  };
}

/** The directory, A to Z, with how much equipment each looks after and their open jobs. */
export async function listVendors(): Promise<Vendor[]> {
  const [{ data, error }, { data: items }, { data: open }] = await Promise.all([
    db().from("vendors").select("*").eq("active", true).order("name"),
    db().from("items").select("vendor_id").eq("active", true).not("vendor_id", "is", null),
    db().from("work_orders").select("vendor_id").in("status", ["open", "in_progress", "on_hold"]).not("vendor_id", "is", null),
  ]);
  if (error) throw error;
  const tally = (rows: Row[] | null) => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) m.set(String(r.vendor_id), (m.get(String(r.vendor_id)) ?? 0) + 1);
    return m;
  };
  const itemN = tally(items);
  const openN = tally(open);
  return (data ?? []).map((r) => ({ ...toVendor(r), itemCount: itemN.get(String(r.id)) ?? 0, openCount: openN.get(String(r.id)) ?? 0 }));
}

/** Who services a piece of equipment, for the job page ("Services this equipment: … Call"). */
export async function itemVendor(itemId: string | null): Promise<Pick<Vendor, "id" | "name" | "phone"> | null> {
  if (!itemId) return null;
  const { data } = await db().from("items").select("vendor:vendors(id, name, phone)").eq("id", itemId).maybeSingle();
  const v = data ? joined(data as Row, "vendor") : null;
  return v ? { id: String(v.id), name: String(v.name), phone: s(v.phone) } : null;
}

/** One vendor, the equipment they service, and every job they were called out for or that was on their equipment. */
export async function getVendor(id: string): Promise<{ vendor: Vendor; items: Item[]; jobs: WorkOrder[] } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await db().from("vendors").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { data: it } = await db().from("items").select(ITEM_SELECT).eq("vendor_id", id).eq("active", true).order("name");
  const items = (it ?? []).map(toItem);
  const ids = items.map((i) => i.id);
  const { data: wo } = await db()
    .from("work_orders")
    .select(WO_SELECT)
    .or(ids.length ? `vendor_id.eq.${id},item_id.in.(${ids.join(",")})` : `vendor_id.eq.${id}`)
    .order("created_at", { ascending: false })
    .limit(200);
  return { vendor: toVendor(data), items, jobs: await attachThumbs((wo ?? []).map(toWorkOrder)) };
}

// ---------------------------------------------------------------------------
// Schedules
// ---------------------------------------------------------------------------

export async function listSchedules(): Promise<Schedule[]> {
  const { data, error } = await db()
    .from("schedules")
    .select("*, area:areas(name), item:items(name)")
    .order("active", { ascending: false })
    .order("next_due_on", { nullsFirst: false });
  if (error) throw error;
  return (data ?? []).map(toSchedule);
}

/** The latest jobs a recurring job has made, newest first. */
export async function listScheduleJobs(scheduleId: string, limit = 12): Promise<WorkOrder[]> {
  const { data, error } = await db()
    .from("work_orders")
    .select("*, area:areas(name, department), item:items(name)")
    .eq("schedule_id", scheduleId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map(toWorkOrder);
}

/**
 * The first time someone on the maintenance team opens a job, note it, so the
 * reporter sees "Seen by Patrick" instead of wondering. Never blocks the page:
 * a failed write (say, before migration-maintenance-2.sql has run) is ignored.
 */
export async function markSeen(woId: string, email: string): Promise<boolean> {
  try {
    const { data, error } = await db()
      .from("work_orders")
      .update({ seen_at: new Date().toISOString(), seen_by: email })
      .eq("id", woId)
      .is("seen_at", null)
      .select("id");
    return !error && !!data?.length;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// The hub tile
// ---------------------------------------------------------------------------

export async function hubCounts(email: string): Promise<{ open: number; urgent: number; overdue: number; mine: number }> {
  const { data, error } = await db().from("work_orders").select("status, priority, due_on, assignee_email").in("status", ["open", "in_progress", "on_hold"]);
  if (error) throw error;
  const today = clubToday();
  const rows = data ?? [];
  return {
    open: rows.length,
    urgent: rows.filter((r) => r.priority === "urgent").length,
    overdue: rows.filter((r) => isOverdue({ status: r.status as Status, dueOn: s(r.due_on) }, today)).length,
    mine: rows.filter((r) => r.assignee_email === email).length,
  };
}
