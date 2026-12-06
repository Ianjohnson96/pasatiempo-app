"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { assertApp, roleIn } from "@/lib/hub/access";
import { logActivity } from "@/lib/hub/log";
import { sendMail } from "@/lib/mail";
import { canDeleteArea, groupKey, moveSorted, nextSort, describeUse } from "./areas";
import { areaUse, clubToday, db, listGroups, listPeople, PHOTO_BUCKET, toSchedule, toWorkOrder } from "./data";
import { checklistSchedules } from "./checklist";
import { cleanOverrides, EDITABLE, type EmailKind } from "./email-copy";
import { sampleEmail } from "./email-samples";
import { notify } from "./notify";
import { inLine, reorder, type QueueMove } from "./queue";
import { can, canMove, VIEW_COOKIE, viewRole, type Action } from "./rules";
import { getSettings, runSchedule, sendSummaryIfDue } from "./run";
import { addDays, fromCompletion, nextOccurrence, skipOne, validateRule, type RepeatRule } from "./schedule";
import { withDefaults, type MxSettings } from "./settings";
import {
  CATEGORIES,
  PRIORITIES,
  STATUS_LABEL,
  type ActionResult,
  type Category,
  type MxRole,
  type Priority,
  type Status,
  type WorkOrder,
} from "./types";

// Every change to Fix Me goes through here. Each action re-checks the
// signed-in person's role and, for a work order, what that role may do to it
// (./rules.ts): server actions are public endpoints, so a hidden button is not
// a permission. Alerts go out after the response (next/server `after`), so a
// slow push service never makes "Mark done" feel slow.

const BASE = "/admin/fix-me";
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const MAX_PHOTOS = 6;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f-]{36}$/i;

function fail(e: unknown, fallback: string): { ok: false; error: string } {
  if (e instanceof Error && e.message && !/fetch failed|JWT|PGRST|violates|duplicate key|relation|schema/i.test(e.message))
    return { ok: false, error: e.message };
  return { ok: false, error: fallback };
}

async function me(): Promise<{ email: string; role: MxRole }> {
  const p = await assertApp("maintenance");
  // An admin seeing Fix Me as a tech or a reporter acts as one, so what they
  // check is what Patrick or a reporter gets.
  return { email: p.email, role: viewRole(roleIn(p, "maintenance") as MxRole, (await cookies()).get(VIEW_COOKIE)?.value) };
}

/** Admins: see and use Fix Me as a tech or a reporter, or go back to their own view. */
export async function setView(view: "tech" | "reporter" | null): Promise<ActionResult> {
  const p = await assertApp("maintenance");
  if (roleIn(p, "maintenance") !== "admin") return { ok: false, error: "Only Fix Me admins can switch views." };
  const jar = await cookies();
  if (view === "tech" || view === "reporter") jar.set(VIEW_COOKIE, view, { path: BASE, httpOnly: true, sameSite: "lax", secure: true, maxAge: 8 * 3600 });
  else jar.delete({ name: VIEW_COOKIE, path: BASE });
  await logActivity({ actor: p.email, app: "maintenance", action: view ? `view.${view}` : "view.admin" });
  revalidatePath(BASE, "layout");
  return { ok: true, value: undefined };
}

function refresh(wo?: { number: number }) {
  revalidatePath("/admin");
  revalidatePath(BASE, "layout");
  if (wo) revalidatePath(`${BASE}/wo/${wo.number}`);
}

async function load(id: string): Promise<WorkOrder> {
  if (!UUID_RE.test(id)) throw new Error("That job doesn't exist.");
  const { data, error } = await db().from("work_orders").select("*, area:areas(name, department), item:items(name)").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("That job no longer exists.");
  return toWorkOrder(data);
}

function check(role: MxRole, action: Action, email: string, wo?: WorkOrder) {
  if (!can(role, action, email, wo)) throw new Error("You don't have access to do that.");
}

async function logEvent(woId: string, kind: string, actor: string, f: { body?: string | null; from?: string | null; to?: string | null } = {}) {
  const { data, error } = await db()
    .from("events")
    .insert({ work_order_id: woId, kind, actor, body: f.body ?? null, from_value: f.from ?? null, to_value: f.to ?? null })
    .select("id")
    .single();
  if (error) throw error;
  return String(data.id);
}

async function touch(id: string, patch: Record<string, unknown>) {
  const { error } = await db()
    .from("work_orders")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

function str(fd: FormData, k: string, max = 2000): string | null {
  const v = fd.get(k);
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, max);
  return t || null;
}

function uuidOrNull(v: string | null | undefined): string | null {
  return v && UUID_RE.test(v) ? v : null;
}

/** Photos from a form, already shrunk in the browser (components/fix-me/PhotoPicker.tsx). */
/** Store photos against a job (and the update they came with); returns their storage paths. */
async function savePhotos(woId: string, files: File[], eventId: string | null, actor: string): Promise<string[]> {
  const saved: string[] = [];
  for (const f of files.slice(0, MAX_PHOTOS)) {
    if (!f.size) continue;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) throw new Error("Photos must be JPEG, PNG or WebP.");
    if (f.size > MAX_PHOTO_BYTES) throw new Error("A photo is too large. Try again: the app shrinks them before sending.");
    const ext = f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
    const path = `${woId}/${randomUUID()}.${ext}`;
    const { error } = await db()
      .storage.from(PHOTO_BUCKET)
      .upload(path, Buffer.from(await f.arrayBuffer()), { contentType: f.type, upsert: false });
    if (error) throw new Error("Couldn't save the photo. Check your signal and try again.");
    // The picker names files "photo_<w>x<h>.jpg" so the size is known without decoding.
    const size = f.name.match(/_(\d+)x(\d+)\./);
    await db()
      .from("photos")
      .insert({ work_order_id: woId, event_id: eventId, path, width: size ? Number(size[1]) : null, height: size ? Number(size[2]) : null, taken_by: actor });
    saved.push(path);
  }
  return saved;
}

function filesFrom(fd: FormData): File[] {
  return fd.getAll("photos").filter((f): f is File => typeof f !== "string" && f.size > 0);
}

// ---------------------------------------------------------------------------
// Work orders
// ---------------------------------------------------------------------------

/** "Send to maintenance": a new job, with photos. Only "what's wrong" is required. */
export async function createWorkOrder(fd: FormData): Promise<ActionResult<{ number: number }>> {
  try {
    const { email, role } = await me();
    check(role, "create", email);
    const title = str(fd, "title", 140);
    if (!title) return { ok: false, error: "Say what's wrong in a few words." };
    const priority = (str(fd, "priority") ?? "normal") as Priority;
    if (!PRIORITIES.includes(priority)) return { ok: false, error: "Pick a priority." };
    // "When": the reporter's needed-by date (round 2 lets reporters give one).
    let dueOn = str(fd, "dueOn");
    if (dueOn && !DATE_RE.test(dueOn)) return { ok: false, error: "That date doesn't look right." };
    if (dueOn && dueOn < clubToday()) return { ok: false, error: "The needed-by date is in the past." };
    // No date given: the settings' target for this priority (urgent = today, normal = a week…).
    if (!dueOn) {
      const days = (await getSettings()).dueDays[priority];
      if (days != null) dueOn = addDays(clubToday(), days);
    }

    const { data, error } = await db()
      .from("work_orders")
      .insert({
        title,
        details: str(fd, "details"),
        area_id: uuidOrNull(str(fd, "areaId")),
        item_id: uuidOrNull(str(fd, "itemId")),
        spot: str(fd, "spot", 200),
        priority,
        reported_by: email,
        due_on: dueOn,
        timing_note: str(fd, "timingNote", 200),
      })
      .select("id")
      .single();
    if (error) throw error;
    const id = String(data.id);
    const eventId = await logEvent(id, "created", email);
    const shots = await savePhotos(id, filesFrom(fd), eventId, email);
    // Urgent goes to the front of the team's queue; Patrick can reorder.
    // Never fails the report (e.g. before the queue column exists).
    if (priority === "urgent") await applyQueueMove(id, "next").catch(() => undefined);
    const wo = await load(id);
    refresh(wo);
    after(() => notify({ kind: "created", priority }, wo, email, { photoPaths: shots }));
    return { ok: true, value: { number: wo.number } };
  } catch (e) {
    return fail(e, "Couldn't send the report. Check your signal and try again.");
  }
}

/**
 * Move a job along. The team uses every step; a reporter can only mark their
 * own report completed ("done") or reopen it when it's still broken.
 * `expectedOn` goes with Waiting: when the team expects to get back to it.
 */
export async function setStatus(id: string, to: Status, reason?: string | null, expectedOn?: string | null): Promise<ActionResult> {
  return changeStatus(id, to, reason, expectedOn, []);
}

/** Mark done with what was done and an after photo or two, which go on the done update in the thread. */
export async function markDone(fd: FormData): Promise<ActionResult> {
  return changeStatus(str(fd, "id") ?? "", "done", str(fd, "note", 2000), null, filesFrom(fd));
}

async function changeStatus(
  id: string,
  to: Status,
  reason: string | null | undefined,
  expectedOn: string | null | undefined,
  files: File[],
): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    const wo = await load(id);
    const action: Action = to === "cancelled" ? "cancel" : "status";
    check(role, action, email, wo);
    if (wo.status === to) return { ok: true, value: undefined };
    if (!canMove(wo.status, to))
      return { ok: false, error: `A ${STATUS_LABEL[wo.status].toLowerCase()} job can't go straight to ${STATUS_LABEL[to].toLowerCase()}.` };
    if (to === "on_hold" && !reason?.trim()) return { ok: false, error: "Say what it's waiting on." };
    const expected = to === "on_hold" && expectedOn ? expectedOn : null;
    if (expected && !DATE_RE.test(expected)) return { ok: false, error: "That date doesn't look right." };

    const now = new Date().toISOString();
    const patch: Record<string, unknown> = {
      status: to,
      hold_reason: to === "on_hold" ? reason!.trim().slice(0, 200) : null,
      expected_on: expected,
    };
    if (to === "in_progress") {
      patch.started_at = wo.startedAt ?? now;
      if (!wo.assignee) patch.assignee_email = email; // starting an unassigned job takes it
    }
    if (to === "done") patch.done_at = now;
    if (to === "open") patch.done_at = null;
    // The queue is what's next: a job leaves it once it's started, waiting,
    // done or cancelled.
    if (to !== "open") patch.queue_pos = null;
    await touch(id, patch);
    const eventId = await logEvent(id, "status", email, { from: wo.status, to, body: reason?.trim() || null });
    const shots = files.length ? await savePhotos(id, files, eventId, email) : [];

    // A from-completion schedule starts counting again from today.
    if (to === "done" && wo.scheduleId) {
      const { data: srow } = await db().from("schedules").select("*").eq("id", wo.scheduleId).maybeSingle();
      if (srow) {
        const sch = toSchedule(srow);
        if (sch.rule.basis === "completion" && !sch.nextDueOn) {
          const next = fromCompletion(sch.rule, clubToday());
          await db().from("schedules").update({ start_on: next.startOn, next_due_on: next.nextDueOn, updated_at: now }).eq("id", sch.id);
        }
      }
    }

    const next = await load(id);
    refresh(next);
    after(() => notify({ kind: "status", to }, next, email, { note: reason?.trim() || undefined, photoPaths: shots }));
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't update the status.");
  }
}

/** Assign (or unassign with null). "Take it" is assigning yourself. */
export async function assign(id: string, to: string | null): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    const wo = await load(id);
    check(role, "assign", email, wo);
    const target = to ? to.trim().toLowerCase() : null;
    if (wo.assignee === target) return { ok: true, value: undefined };
    // Jobs go to the maintenance team only: Patrick and his assistant.
    if (target && !(await listPeople()).some((p) => p.email === target && p.role === "tech"))
      return { ok: false, error: "Jobs can only go to the maintenance team." };
    await touch(id, { assignee_email: target });
    await logEvent(id, "assign", email, { from: wo.assignee, to: target });
    const next = await load(id);
    refresh(next);
    if (target && target !== email) after(() => notify({ kind: "assigned", to: target }, next, email));
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't change who it's assigned to.");
  }
}

/** Rewrite the line's positions 1..n after a move (no permission check: callers do that). */
async function applyQueueMove(id: string, move: QueueMove): Promise<void> {
  const { data, error } = await db().from("work_orders").select("id, status, queue_pos").not("queue_pos", "is", null).eq("status", "open");
  if (error) throw error;
  const line = inLine((data ?? []).map((r) => ({ id: String(r.id), status: r.status as Status, queuePos: Number(r.queue_pos) }))).map((w) => w.id);
  const next = reorder(line, id, move);
  const pos = new Map(next.map((x, i) => [x, i + 1]));
  const changed = [...new Set([...line, ...next])].filter((x) => (line.includes(x) ? line.indexOf(x) + 1 : null) !== (pos.get(x) ?? null));
  await Promise.all(
    changed.map((x) =>
      db()
        .from("work_orders")
        .update({ queue_pos: pos.get(x) ?? null })
        .eq("id", x),
    ),
  );
}

/**
 * Put a job in the team's queue, move it, or take it out. Rewrites the line's
 * positions 1..n so the order stays clean.
 */
export async function moveInQueue(id: string, move: QueueMove): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    const wo = await load(id);
    check(role, "queue", email, wo);
    if (wo.status !== "open" && move !== "remove") return { ok: false, error: "Only jobs nobody has started go in the queue." };
    await applyQueueMove(id, move);
    if (move === "add" || move === "next" || move === "remove")
      await logEvent(id, "edit", email, {
        body: move === "remove" ? "Took it out of the queue" : move === "next" ? "Put it next in the queue" : "Added it to the queue",
      });
    refresh(wo);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't change the queue.");
  }
}

export async function setPriority(id: string, p: Priority): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    const wo = await load(id);
    check(role, "priority", email, wo);
    if (!PRIORITIES.includes(p)) return { ok: false, error: "Pick a priority." };
    if (wo.priority === p) return { ok: true, value: undefined };
    await touch(id, { priority: p });
    await logEvent(id, "priority", email, { from: wo.priority, to: p });
    refresh(wo);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't change the priority.");
  }
}

export async function setDueDate(id: string, dueOn: string | null): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    const wo = await load(id);
    check(role, "priority", email, wo);
    if (dueOn && !DATE_RE.test(dueOn)) return { ok: false, error: "That date doesn't look right." };
    await touch(id, { due_on: dueOn || null });
    await logEvent(id, "edit", email, { body: dueOn ? `Due date set to ${dueOn}` : "Due date removed" });
    refresh(wo);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't change the due date.");
  }
}

export async function editWorkOrder(fd: FormData): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    const wo = await load(str(fd, "id") ?? "");
    check(role, "edit", email, wo);
    const title = str(fd, "title", 140);
    if (!title) return { ok: false, error: "A job needs a title." };
    const next = {
      title,
      details: str(fd, "details"),
      spot: str(fd, "spot", 200),
      area_id: uuidOrNull(str(fd, "areaId")),
      item_id: uuidOrNull(str(fd, "itemId")),
      timing_note: str(fd, "timingNote", 200),
    };
    // Say what changed in the thread ("changed what's wrong and where"), so
    // nobody has to compare versions.
    const changed = editedParts(wo, next);
    if (!changed.length) return { ok: true, value: undefined };
    await touch(wo.id, next);
    await logEvent(wo.id, "edit", email, { body: `Changed ${listWords(changed)}` });
    refresh(wo);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't save the changes.");
  }
}

function listWords(items: string[]): string {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function editedParts(
  wo: WorkOrder,
  n: { title: string; details: string | null; spot: string | null; area_id: string | null; item_id: string | null; timing_note: string | null },
): string[] {
  const out: string[] = [];
  if (n.title !== wo.title) out.push("what's wrong");
  if ((n.details ?? null) !== (wo.details ?? null)) out.push("the details");
  if (n.area_id !== wo.areaId || (n.spot ?? null) !== (wo.spot ?? null)) out.push("where");
  if (n.item_id !== wo.itemId) out.push("the equipment");
  if ((n.timing_note ?? null) !== (wo.timingNote ?? null)) out.push("the best time");
  return out;
}

/** A comment, optionally with photos. Also "Me too" from the report screen. */
export async function addComment(fd: FormData): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    const wo = await load(str(fd, "id") ?? "");
    check(role, "comment", email, wo);
    const body = str(fd, "body", 4000);
    const files = filesFrom(fd);
    if (!body && !files.length) return { ok: false, error: "Write something or add a photo." };
    const eventId = await logEvent(wo.id, "comment", email, { body });
    await savePhotos(wo.id, files, eventId, email);
    await touch(wo.id, {});
    // Commenting on a job means you care how it ends.
    if (email !== wo.reportedBy && email !== wo.assignee)
      await db().from("watchers").upsert({ work_order_id: wo.id, email }, { onConflict: "work_order_id,email" });
    refresh(wo);
    after(() => notify({ kind: "comment" }, wo, email, { comment: body ?? undefined }));
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't post that. Check your signal and try again.");
  }
}

export async function toggleFollow(id: string): Promise<ActionResult<{ following: boolean }>> {
  try {
    const { email, role } = await me();
    const wo = await load(id);
    check(role, "follow", email, wo);
    const { data } = await db().from("watchers").select("email").eq("work_order_id", id).eq("email", email).maybeSingle();
    if (data) await db().from("watchers").delete().eq("work_order_id", id).eq("email", email);
    else await db().from("watchers").insert({ work_order_id: id, email });
    refresh(wo);
    return { ok: true, value: { following: !data } };
  } catch (e) {
    return fail(e, "Couldn't change that.");
  }
}

export async function deleteWorkOrder(id: string): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    const wo = await load(id);
    check(role, "delete", email, wo);
    const { data: files } = await db().storage.from(PHOTO_BUCKET).list(id);
    if (files?.length)
      await db()
        .storage.from(PHOTO_BUCKET)
        .remove(files.map((f) => `${id}/${f.name}`));
    const { error } = await db().from("work_orders").delete().eq("id", id);
    if (error) throw error;
    await logActivity({ actor: email, app: "maintenance", action: "work_order.delete", target: `#${wo.number}`, detail: { title: wo.title } });
    refresh();
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't delete it.");
  }
}

// ---------------------------------------------------------------------------
// Equipment
// ---------------------------------------------------------------------------

export async function saveItem(fd: FormData): Promise<ActionResult<{ id: string }>> {
  try {
    const { email, role } = await me();
    check(role, "items", email);
    const id = str(fd, "id");
    const name = str(fd, "name", 120);
    if (!name) return { ok: false, error: "Give the equipment a name." };
    const category = (str(fd, "category") ?? "other") as Category;
    if (!CATEGORIES.includes(category)) return { ok: false, error: "Pick a category." };
    const purchased = str(fd, "purchasedOn");
    const warranty = str(fd, "warrantyEndsOn");
    if ((purchased && !DATE_RE.test(purchased)) || (warranty && !DATE_RE.test(warranty))) return { ok: false, error: "Check the dates." };
    const row = {
      name,
      category,
      area_id: uuidOrNull(str(fd, "areaId")),
      tag: str(fd, "tag", 40),
      make: str(fd, "make", 80),
      model: str(fd, "model", 80),
      serial: str(fd, "serial", 80),
      purchased_on: purchased,
      warranty_ends_on: warranty,
      warranty_notes: str(fd, "warrantyNotes", 500),
      // Round 4: the vendor comes from the directory (or is added to it from
      // this form); the old typed-in fields are cleared once it's saved.
      vendor_id: await vendorFromForm(fd, email),
      vendor_name: null,
      vendor_phone: null,
      vendor_email: null,
      notes: str(fd, "notes"),
      updated_at: new Date().toISOString(),
    };
    let saved = id;
    if (id) {
      if (!UUID_RE.test(id)) return { ok: false, error: "That equipment doesn't exist." };
      const { error } = await db().from("items").update(row).eq("id", id);
      if (error) throw error;
    } else {
      const { data, error } = await db()
        .from("items")
        .insert({ ...row, created_by: email })
        .select("id")
        .single();
      if (error) throw error;
      saved = String(data.id);
    }
    refresh();
    revalidatePath(`${BASE}/items/${saved}`);
    return { ok: true, value: { id: saved! } };
  } catch (e) {
    return fail(e, "Couldn't save the equipment.");
  }
}

export async function archiveItem(id: string): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    check(role, "items", email);
    const { error } = await db().from("items").update({ active: false, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw error;
    refresh();
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't remove the equipment.");
  }
}

export interface ImportRow {
  name: string;
  area?: string;
  category?: string;
  tag?: string;
  make?: string;
  model?: string;
  serial?: string;
  warrantyEndsOn?: string;
  vendorName?: string;
  vendorPhone?: string;
}

/** Bulk add equipment from a spreadsheet (parsed and previewed in the browser first). */
export async function importItems(rows: ImportRow[]): Promise<ActionResult<{ added: number }>> {
  try {
    const { email, role } = await me();
    check(role, "items", email);
    const clean = rows.filter((r) => r.name?.trim());
    if (!clean.length) return { ok: false, error: "No rows with a name to add." };
    if (clean.length > 1000) return { ok: false, error: "Import 1,000 rows or fewer at a time." };
    const { data: areas } = await db().from("areas").select("id, name");
    const areaId = (n?: string) => (n ? ((areas ?? []).find((a) => String(a.name).toLowerCase() === n.trim().toLowerCase())?.id ?? null) : null);
    const lower = (c?: string) =>
      (c ?? "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z]/g, "");
    const catOf = (c?: string): Category => {
      const k = lower(c);
      return (CATEGORIES.find((x) => x.replace("_", "") === k || k.startsWith(x.slice(0, 4))) ?? "other") as Category;
    };
    // Vendors named in the sheet join the directory (once each), and the equipment links to them.
    const vendorIds = await ensureVendors(
      clean.filter((r) => r.vendorName?.trim()).map((r) => ({ name: r.vendorName!.trim(), phone: r.vendorPhone?.trim() || null })),
      email,
    );
    const insert = clean.map((r) => ({
      name: r.name.trim().slice(0, 120),
      area_id: areaId(r.area),
      category: catOf(r.category),
      tag: r.tag?.trim() || null,
      make: r.make?.trim() || null,
      model: r.model?.trim() || null,
      serial: r.serial?.trim() || null,
      warranty_ends_on: r.warrantyEndsOn && DATE_RE.test(r.warrantyEndsOn.trim()) ? r.warrantyEndsOn.trim() : null,
      vendor_id: r.vendorName?.trim() ? (vendorIds.get(r.vendorName.trim().toLowerCase()) ?? null) : null,
      created_by: email,
    }));
    const { error } = await db().from("items").insert(insert);
    if (error) throw error;
    await logActivity({ actor: email, app: "maintenance", action: "items.import", detail: { added: insert.length } });
    refresh();
    return { ok: true, value: { added: insert.length } };
  } catch (e) {
    return fail(e, "Couldn't import the equipment.");
  }
}

// ---------------------------------------------------------------------------
// Vendors (round 4): techs and admins keep the directory; everyone can read it
// ---------------------------------------------------------------------------

/** Name → id for these vendors, adding any not yet in the directory. Matched without regard to case. */
async function ensureVendors(list: { name: string; phone?: string | null; email?: string | null }[], actor: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!list.length) return out;
  const { data: have, error } = await db().from("vendors").select("id, name");
  if (error) throw error;
  for (const v of have ?? []) out.set(String(v.name).toLowerCase(), String(v.id));
  const fresh = new Map<string, { name: string; phone: string | null; email: string | null; created_by: string }>();
  for (const v of list) {
    const k = v.name.trim().toLowerCase();
    if (!k || out.has(k) || fresh.has(k)) continue;
    fresh.set(k, { name: v.name.trim().slice(0, 120), phone: v.phone?.slice(0, 40) || null, email: v.email?.slice(0, 120) || null, created_by: actor });
  }
  if (fresh.size) {
    const { data: added, error: addErr } = await db()
      .from("vendors")
      .insert([...fresh.values()])
      .select("id, name");
    if (addErr) throw addErr;
    for (const v of added ?? []) out.set(String(v.name).toLowerCase(), String(v.id));
  }
  return out;
}

/** The equipment form's vendor: one picked from the directory, a new one typed in ("new"), or none. */
async function vendorFromForm(fd: FormData, actor: string): Promise<string | null> {
  const pick = str(fd, "vendorId");
  if (pick === "new") {
    const name = str(fd, "newVendorName", 120);
    if (!name) return null;
    const ids = await ensureVendors([{ name, phone: str(fd, "newVendorPhone", 40), email: str(fd, "newVendorEmail", 120) }], actor);
    return ids.get(name.toLowerCase()) ?? null;
  }
  return uuidOrNull(pick);
}

export async function saveVendor(fd: FormData): Promise<ActionResult<{ id: string }>> {
  try {
    const { email, role } = await me();
    check(role, "items", email);
    const id = str(fd, "id");
    const name = str(fd, "name", 120);
    if (!name) return { ok: false, error: "Give the vendor a name." };
    const site = str(fd, "website", 200);
    const row = {
      name,
      trade: str(fd, "trade", 80),
      contact_name: str(fd, "contactName", 120),
      phone: str(fd, "phone", 40),
      email: str(fd, "email", 120),
      website: site && !/^https?:\/\//i.test(site) ? `https://${site}` : site,
      account_no: str(fd, "accountNo", 80),
      notes: str(fd, "notes"),
      updated_at: new Date().toISOString(),
    };
    if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) return { ok: false, error: "Check the email address." };
    let saved = id;
    if (id) {
      if (!UUID_RE.test(id)) return { ok: false, error: "That vendor doesn't exist." };
      const { error } = await db().from("vendors").update(row).eq("id", id);
      if (error) throw error;
    } else {
      const { data, error } = await db()
        .from("vendors")
        .insert({ ...row, created_by: email })
        .select("id")
        .single();
      if (error) throw error;
      saved = String(data.id);
    }
    refresh();
    return { ok: true, value: { id: saved! } };
  } catch (e) {
    if (/duplicate|vendors_name_key/i.test(String((e as { message?: string })?.message ?? e)))
      return { ok: false, error: "There's already a vendor with that name." };
    return fail(e, "Couldn't save the vendor.");
  }
}

/** Take a vendor out of the directory. Their equipment and past jobs keep the link, so the history still says who did the work. */
export async function archiveVendor(id: string): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    check(role, "items", email);
    if (!UUID_RE.test(id)) return { ok: false, error: "That vendor doesn't exist." };
    const { error } = await db().from("vendors").update({ active: false, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw error;
    await logActivity({ actor: email, app: "maintenance", action: "vendor.remove", detail: { id } });
    refresh();
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't remove the vendor.");
  }
}

/** Which vendor is called out for a job (the team and admins). Said in the job's thread. */
export async function setJobVendor(woId: string, vendorId: string | null): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    check(role, "items", email);
    const wo = await load(woId);
    const next = uuidOrNull(vendorId);
    if (next === wo.vendorId) return { ok: true, value: undefined };
    let name: string | null = null;
    if (next) {
      const { data } = await db().from("vendors").select("name").eq("id", next).maybeSingle();
      if (!data) return { ok: false, error: "That vendor doesn't exist." };
      name = String(data.name);
    }
    await touch(wo.id, { vendor_id: next });
    await logEvent(wo.id, "edit", email, { body: name ? `Called out ${name}` : "Took the vendor off this job" });
    refresh(wo);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't set the vendor.");
  }
}

// ---------------------------------------------------------------------------
// Areas (admins)
// ---------------------------------------------------------------------------

/** The sorts of the areas in one group, to put a new or moved area after them. */
async function groupSorts(department: string): Promise<number[]> {
  const { data } = await db().from("areas").select("sort").eq("department", department);
  return (data ?? []).map((r) => Number(r.sort));
}

/**
 * Add an area, or change one: its name, its group (moving it puts it at the
 * end of the new group), or whether it shows on the report form.
 */
export async function saveArea(input: { id?: string; name: string; department: string; active?: boolean }): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    check(role, "schedules", email);
    const name = input.name.trim().replace(/\s+/g, " ").slice(0, 80);
    if (!name) return { ok: false, error: "Give the area a name." };
    const groups = await listGroups();
    if (!groups.some((g) => g.key === input.department)) return { ok: false, error: "Pick a group for the area." };
    let row: { name: string; department: string; active: boolean; sort?: number } = { name, department: input.department, active: input.active !== false };
    let error;
    if (input.id) {
      const { data: was } = await db().from("areas").select("department").eq("id", input.id).maybeSingle();
      if (!was) return { ok: false, error: "That area is gone. Refresh the page." };
      if (was.department !== input.department) row = { ...row, sort: nextSort(await groupSorts(input.department)) };
      ({ error } = await db().from("areas").update(row).eq("id", input.id));
    } else {
      ({ error } = await db()
        .from("areas")
        .insert({ ...row, sort: nextSort(await groupSorts(input.department)) }));
    }
    if (error) return { ok: false, error: /duplicate/i.test(error.message) ? `There's already an area called “${name}”.` : "Couldn't save the area." };
    refresh();
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't save the area.");
  }
}

/** Delete an area nothing has used. One with jobs, equipment or recurring jobs is hidden instead. */
export async function deleteArea(id: string): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    check(role, "schedules", email);
    if (!UUID_RE.test(id)) return { ok: false, error: "That area is gone. Refresh the page." };
    // Checked here, not only in the screen: the database would quietly unlink
    // old jobs from a deleted area rather than refuse.
    const use = (await areaUse())[id];
    if (!canDeleteArea(use)) return { ok: false, error: `It has ${describeUse(use!)}, so it can only be hidden.` };
    const { error } = await db().from("areas").delete().eq("id", id);
    if (error) throw error;
    refresh();
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't delete the area.");
  }
}

/** Add a group of areas, or rename one. A new group goes at the end. */
export async function saveGroup(input: { key?: string; label: string }): Promise<ActionResult<{ key: string }>> {
  try {
    const { email, role } = await me();
    check(role, "schedules", email);
    const label = input.label.trim().replace(/\s+/g, " ").slice(0, 60);
    if (!label) return { ok: false, error: "Give the group a name." };
    const groups = await listGroups();
    if (groups.some((g) => g.key !== input.key && g.label.toLowerCase() === label.toLowerCase()))
      return { ok: false, error: `There's already a group called “${label}”.` };
    let key = input.key;
    if (key) {
      if (!groups.some((g) => g.key === key)) return { ok: false, error: "That group is gone. Refresh the page." };
      const { error } = await db().from("departments").update({ label }).eq("key", key);
      if (error) throw error;
    } else {
      key = groupKey(label, groups.map((g) => g.key));
      const { error } = await db()
        .from("departments")
        .insert({ key, label, sort: nextSort(groups.map((g) => g.sort)) });
      if (error) throw error;
    }
    refresh();
    return { ok: true, value: { key } };
  } catch (e) {
    return fail(e, "Couldn't save the group.");
  }
}

/** Move a group up or down the list (the order it shows on the report form). */
export async function moveGroup(key: string, dir: "up" | "down"): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    check(role, "schedules", email);
    const groups = await listGroups();
    const changes = moveSorted(groups, groups.findIndex((g) => g.key === key), dir, (g) => g.key);
    for (const c of changes) {
      const { error } = await db().from("departments").update({ sort: c.sort }).eq("key", c.key);
      if (error) throw error;
    }
    refresh();
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't move the group.");
  }
}

/** Delete a group with no areas left in it, hidden ones included. */
export async function deleteGroup(key: string): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    check(role, "schedules", email);
    const { count } = await db().from("areas").select("id", { count: "exact", head: true }).eq("department", key);
    if (count) return { ok: false, error: "Move or delete its areas first, hidden ones too." };
    const { error } = await db().from("departments").delete().eq("key", key);
    if (error) throw error;
    refresh();
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't delete the group.");
  }
}

// ---------------------------------------------------------------------------
// Recurring jobs (the planner: techs and admins)
// ---------------------------------------------------------------------------

export interface ScheduleInput {
  id?: string;
  title: string;
  details?: string;
  areaId?: string | null;
  itemId?: string | null;
  priority: Priority;
  assignee?: string | null;
  rule: RepeatRule;
  startOn: string;
  leadDays: number;
}

export async function saveSchedule(input: ScheduleInput): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    check(role, "plan", email);
    const title = input.title.trim().slice(0, 140);
    if (!title) return { ok: false, error: "Say what needs doing." };
    if (!PRIORITIES.includes(input.priority)) return { ok: false, error: "Pick a priority." };
    const ruleErr = validateRule(input.rule);
    if (ruleErr) return { ok: false, error: ruleErr };
    if (!DATE_RE.test(input.startOn)) return { ok: false, error: "Pick the first date." };
    const leadDays = Math.round(Number(input.leadDays));
    if (!(leadDays >= 0 && leadDays <= 60)) return { ok: false, error: "Create it 0 to 60 days early." };
    // The first due date: the start date itself if it fits the rule, else the next that does.
    const first = nextOccurrence(input.rule, input.startOn, addDays(input.startOn, -1));
    if (!first) return { ok: false, error: "That repeat never happens. Check the days and months." };
    const today = clubToday();
    const nextDue = first >= today ? first : nextOccurrence(input.rule, input.startOn, addDays(today, -1));
    // Recurring jobs go to Patrick, his assistant, or whichever of them is free (none).
    const assignee = input.assignee ? input.assignee.trim().toLowerCase() : null;
    if (assignee && !(await listPeople()).some((p) => p.email === assignee && p.role === "tech"))
      return { ok: false, error: "Recurring jobs can only go to the maintenance team." };
    const row = {
      title,
      details: input.details?.trim() || null,
      area_id: uuidOrNull(input.areaId),
      item_id: uuidOrNull(input.itemId),
      priority: input.priority,
      assignee_email: assignee,
      rule: input.rule,
      start_on: input.startOn,
      lead_days: leadDays,
      next_due_on: nextDue,
      updated_at: new Date().toISOString(),
    };
    const { error } = input.id
      ? await db().from("schedules").update(row).eq("id", input.id)
      : await db()
          .from("schedules")
          .insert({ ...row, created_by: email });
    if (error) throw error;
    refresh();
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't save the recurring job.");
  }
}

/**
 * "Start from a checklist": every ticked task becomes a recurring job, in one
 * go. Tasks whose title is already a recurring job are skipped, so pressing
 * it twice never doubles anything.
 */
export async function addChecklist(input: {
  keys: string[];
  startOn: string;
  assignee?: string | null;
  areas?: Record<string, string | null>;
}): Promise<ActionResult<{ added: number; skipped: number }>> {
  try {
    const { email, role } = await me();
    check(role, "plan", email);
    if (!DATE_RE.test(input.startOn)) return { ok: false, error: "Pick the first date." };
    const assignee = input.assignee ? input.assignee.trim().toLowerCase() : null;
    if (assignee && !(await listPeople()).some((p) => p.email === assignee && p.role === "tech"))
      return { ok: false, error: "Recurring jobs can only go to the maintenance team." };
    const list = checklistSchedules(input.keys ?? [], input.startOn, clubToday());
    if (!list.length) return { ok: false, error: "Tick at least one task." };
    const { data: have, error: haveErr } = await db().from("schedules").select("title");
    if (haveErr) throw haveErr;
    const taken = new Set((have ?? []).map((h) => String(h.title).trim().toLowerCase()));
    const fresh = list.filter((t) => !taken.has(t.title.toLowerCase()));
    if (fresh.length) {
      const { error } = await db()
        .from("schedules")
        .insert(
          fresh.map((t) => ({
            title: t.title,
            details: t.details,
            area_id: uuidOrNull(input.areas?.[t.key] ?? null),
            priority: t.priority,
            assignee_email: assignee,
            rule: t.rule,
            start_on: t.startOn,
            lead_days: 0,
            next_due_on: t.nextDueOn,
            created_by: email,
          })),
        );
      if (error) throw error;
    }
    await logActivity({ actor: email, app: "maintenance", action: "schedule.checklist", detail: { added: fresh.length, skipped: list.length - fresh.length } });
    refresh();
    return { ok: true, value: { added: fresh.length, skipped: list.length - fresh.length } };
  } catch (e) {
    return fail(e, "Couldn't add the checklist.");
  }
}

export async function setScheduleActive(id: string, active: boolean): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    check(role, "plan", email);
    const { error } = await db().from("schedules").update({ active, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw error;
    refresh();
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't change the recurring job.");
  }
}

export async function deleteSchedule(id: string): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    check(role, "plan", email);
    const { error } = await db().from("schedules").delete().eq("id", id);
    if (error) throw error;
    refresh();
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't delete the recurring job.");
  }
}

/** Skip the next date without making a job; the one after becomes next. */
export async function skipNextDate(id: string): Promise<ActionResult<{ nextDueOn: string | null }>> {
  try {
    const { email, role } = await me();
    check(role, "plan", email);
    const { data: row, error } = await db().from("schedules").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!row) return { ok: false, error: "That recurring job no longer exists." };
    const s = toSchedule(row);
    const next = skipOne({ rule: s.rule, startOn: s.startOn, nextDueOn: s.nextDueOn, leadDays: s.leadDays, active: s.active });
    if (!next) return { ok: false, error: "There's no next date to skip: it's waiting on the last one to be done." };
    const { error: upErr } = await db()
      .from("schedules")
      .update({ start_on: next.startOn, next_due_on: next.nextDueOn, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (upErr) throw upErr;
    await logActivity({ actor: email, app: "maintenance", action: "schedule.skip", detail: { id, skipped: s.nextDueOn, next: next.nextDueOn } });
    refresh();
    return { ok: true, value: { nextDueOn: next.nextDueOn } };
  } catch (e) {
    return fail(e, "Couldn't skip it.");
  }
}

/** Make this recurring job's next work order now, instead of waiting for the morning run. */
export async function runScheduleNow(id: string): Promise<ActionResult<{ number: number | null }>> {
  try {
    const { email, role } = await me();
    check(role, "plan", email);
    const number = await runSchedule(id, { force: true, actor: email });
    refresh();
    return { ok: true, value: { number } };
  } catch (e) {
    return fail(e, "Couldn't create the job.");
  }
}

// ---------------------------------------------------------------------------
// Settings (admins) and personal alerts
// ---------------------------------------------------------------------------

export async function saveSettings(next: MxSettings): Promise<ActionResult> {
  try {
    const { email, role } = await me();
    check(role, "schedules", email);
    const s = withDefaults(next);
    if (!["off", "daily", "weekly"].includes(s.summary.frequency)) return { ok: false, error: "Pick how often the summary goes out." };
    if (!(s.summary.weekday >= 0 && s.summary.weekday <= 6)) return { ok: false, error: "Pick a day." };
    for (const p of PRIORITIES) {
      const d = s.dueDays[p];
      if (d != null && !(Number.isInteger(d) && d >= 0 && d <= 365)) return { ok: false, error: "Due days must be 0 to 365, or blank." };
    }
    const current = await getSettings();
    // The email wording is saved on its own screen (saveEmailCopy); keep it.
    const data = { ...s, emails: current.emails ?? {}, summary: { ...s.summary, lastSentOn: current.summary.lastSentOn ?? null } };
    const { error } = await db().from("settings").upsert({ id: 1, data, updated_by: email, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) throw error;
    await logActivity({ actor: email, app: "maintenance", action: "settings.save" });
    revalidatePath(`${BASE}/settings`);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't save the settings.");
  }
}

/** Save the admins' wording for the emails (Settings → Emails). Parts left as the default aren't stored. */
export async function saveEmailCopy(raw: unknown): Promise<ActionResult<{ changed: number }>> {
  try {
    const { email, role } = await me();
    check(role, "schedules", email);
    const c = cleanOverrides(raw);
    if (!c.ok) return { ok: false, error: c.error };
    const current = await getSettings();
    const data = { ...current, emails: c.value };
    const { error } = await db().from("settings").upsert({ id: 1, data, updated_by: email, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) throw error;
    const changed = Object.values(c.value).reduce((n, parts) => n + Object.keys(parts ?? {}).length, 0);
    await logActivity({ actor: email, app: "maintenance", action: "settings.emails", detail: { emails: Object.keys(c.value), changed } });
    revalidatePath(`${BASE}/settings`);
    revalidatePath(`${BASE}/settings/emails`);
    return { ok: true, value: { changed } };
  } catch (e) {
    return fail(e, "Couldn't save the email wording.");
  }
}

/** Send the signed-in admin a sample of one email, with the wording as it stands on screen (saved or not). */
export async function sendTestEmail(kind: EmailKind, raw: unknown): Promise<ActionResult<{ to: string }>> {
  try {
    const { email, role } = await me();
    check(role, "schedules", email);
    if (!(EDITABLE as readonly string[]).includes(kind)) return { ok: false, error: "That email can't be tested." };
    const c = cleanOverrides(raw);
    if (!c.ok) return { ok: false, error: c.error };
    const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://app.pasatiempo.com").replace(/\/$/, "");
    const m = sampleEmail(kind, c.value, site);
    const err = await sendMail({ to: email, subject: `[Test] ${m.subject}`, html: m.html, text: m.text });
    if (err)
      return { ok: false, error: err === "Email isn't set up." ? "Email isn't set up on this site yet, so nothing was sent." : `It didn't send: ${err}` };
    return { ok: true, value: { to: email } };
  } catch (e) {
    return fail(e, "Couldn't send the test email.");
  }
}

/** Send the summary to the usual people right now, whatever the day. */
export async function sendSummaryNow(): Promise<ActionResult<{ sent: number }>> {
  try {
    const { email, role } = await me();
    check(role, "schedules", email);
    const r = await sendSummaryIfDue(clubToday(), { force: true });
    return { ok: true, value: { sent: r.sent } };
  } catch (e) {
    return fail(e, "Couldn't send the summary.");
  }
}

export async function subscribePush(keys: { endpoint: string; p256dh: string; auth: string }, userAgent: string | null): Promise<ActionResult> {
  try {
    const { email } = await me();
    if (!/^https:\/\//.test(keys.endpoint) || !keys.p256dh || !keys.auth) return { ok: false, error: "This browser didn't give a usable subscription." };
    const { error } = await db()
      .from("push_subscriptions")
      .upsert(
        { endpoint: keys.endpoint, email, p256dh: keys.p256dh, auth: keys.auth, user_agent: userAgent?.slice(0, 300) ?? null },
        { onConflict: "endpoint" },
      );
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't turn alerts on.");
  }
}

export async function unsubscribePush(endpoint: string): Promise<ActionResult> {
  try {
    const { email } = await me();
    await db().from("push_subscriptions").delete().eq("endpoint", endpoint).eq("email", email);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't turn alerts off.");
  }
}

export async function savePrefs(p: { push: boolean; email: boolean; digest: boolean }): Promise<ActionResult> {
  try {
    const { email } = await me();
    const { error } = await db().from("notify_prefs").upsert({ email, push: !!p.push, email_alerts: !!p.email, digest: !!p.digest }, { onConflict: "email" });
    if (error) throw error;
    revalidatePath(`${BASE}/settings`);
    return { ok: true, value: undefined };
  } catch (e) {
    return fail(e, "Couldn't save your alert settings.");
  }
}
