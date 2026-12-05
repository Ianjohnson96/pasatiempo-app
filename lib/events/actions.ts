"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { assertCanManageEvent, assertCanManageRegistration, assertEventsViewer } from "./auth";
import {
  eventToRow,
  isMissingLookColumn,
  rowToEvent,
  rowToReg,
  withoutLookColumns,
} from "./map";
import { newId, newSlug, slugify } from "./ids";
import { availability, existingSignup, rosterCount, onRoster, promotable } from "./seats";
import { formatSlot } from "./format";
import {
  parseRules,
  selfServiceError,
  signupPhase,
  windowError,
  windowNote,
  type SignupRules,
} from "./signup-window";
import { normalizeFields } from "./question-builder";
import {
  type EventTheme,
  eventContact,
  logoUploadCheck,
  parseTheme,
  unusedLogoPaths,
  withEmailWording,
  type EmailWords,
  type OrganiserNotify,
  DEFAULT_CONTACT,
} from "./theme";
import { alertOn, alertRecipients, organiserAlert, type AlertKind } from "./organiser-email";
import { TYPE_SWITCH_BLOCKED, crossesTournamentBoundary } from "./editor";
import {
  cleanTeam,
  coerceAnswers,
  coerceTeam,
  duplicateMessage,
  findDuplicate,
  missingRequired,
  needsDuplicateCheck,
  validateTeam,
  teamSize,
  type TeamInput,
} from "./tournament";
import { teamEmails } from "./tournament-email";
import { signupEmail } from "./registration-email";
import { sendMail, type Mail } from "@/lib/mail";
import { resolveOrigin } from "@/lib/caddie/origin";
import { headers } from "next/headers";
import type {
  Answers,
  CustomField,
  EventRec,
  EventType,
  GalleryMode,
  Player,
  RegStatus,
  Registration,
  RosterStyle,
  ScheduleMode,
  Slot,
} from "./types";

const PHOTO_BUCKET = "event-photos";

// Email of the signed-in admin (best-effort; null before auth is wired or when
// signed out). Used to stamp the event creator.
async function currentEmail(): Promise<string | null> {
  try {
    const supa = await createClient();
    const {
      data: { user },
    } = await supa.auth.getUser();
    return user?.email?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Event create / update (admin)
// ---------------------------------------------------------------------------

// Until migration-event-looks.sql has run, the look columns don't exist: save
// without them rather than refusing every edit.
async function withLookFallback<T extends { error: { code?: string; message?: string } | null }>(
  row: Record<string, unknown>,
  write: (row: Record<string, unknown>) => PromiseLike<T>,
): Promise<T> {
  const first = await write(row);
  if (!isMissingLookColumn(first.error)) return first;
  if (row.rules != null && /rules/.test(first.error?.message ?? ""))
    throw new Error(
      "Sign-up dates need a one-time database update (supabase/migration-event-rules.sql) before they can be saved.",
    );
  console.warn("Event looks: run supabase/migration-event-looks.sql — saved without the look.");
  return write(withoutLookColumns(row));
}

// "Name at email" for the person members should contact about an event.
function whoToEmail(ev: Pick<EventRec, "contactName" | "contactEmail">): string {
  const c = eventContact(ev);
  return `${c.name} at ${c.email}`;
}

export interface EventInput {
  id?: string;
  slug?: string;
  title: string;
  type: EventType;
  description: string;
  info: string;
  location: string;
  startsAt: string | null;
  endsAt: string | null;
  scheduleMode: ScheduleMode;
  allowMultiSlot: boolean;
  slotsPrompt: string;
  slots: Slot[];
  capacity: number | null;
  rosterLimit: number | null;
  waitlistEnabled: boolean;
  allowGuests: boolean;
  maxGuests: number | null;
  collectGuestNames: boolean;
  inviteOnly: boolean;
  allowlist: string[];
  inviteOnlyMessage: string;
  customFields: CustomField[];
  pricingEnabled: boolean;
  pricing: string;
  showRoster: boolean;
  rosterStyle: RosterStyle;
  managers: string[];
  status: "draft" | "open" | "closed";
  theme: EventTheme | null;
  contactName: string | null;
  contactEmail: string | null;
  rules: SignupRules | null;
}

export type SaveEventResult =
  | { ok: true; event: EventRec }
  | { ok: false; error: string };

export async function saveEvent(input: EventInput): Promise<SaveEventResult> {
  try {
    return await saveEventInner(input);
  } catch (e) {
    // Surface the real reason to the client (production redacts thrown errors).
    const msg =
      e && typeof e === "object" && "message" in e
        ? String((e as { message: unknown }).message)
        : "Could not save the event.";
    return { ok: false, error: msg };
  }
}

async function saveEventInner(input: EventInput): Promise<SaveEventResult> {
  if (input.id) await assertCanManageEvent(input.id);
  else await assertEventsViewer();
  const supa = createAdminClient("events");

  const cleanSlots: Slot[] = input.slots
    .filter((s) => s.date || s.label.trim() || s.startTime)
    .map((s) => ({
      id: s.id && !s.id.startsWith("tmp_") ? s.id : newId(),
      date: s.date || null,
      startTime: s.startTime || "",
      endTime: s.endTime || "",
      label: s.label.trim(),
      note: (s.note || "").trim().slice(0, 80),
      capacity: s.capacity == null ? null : Math.max(1, Math.floor(s.capacity)),
    }));

  const normalized = normalizeFields(
    input.customFields
      .filter((f) => f.label.trim())
      .map((f) => ({
        ...f,
        id: f.id && !f.id.startsWith("tmp_") ? f.id : newId(),
        label: f.label.trim(),
      })),
    input.type === "tournament",
  );
  if (!normalized.ok) return { ok: false, error: normalized.error };
  const cleanFields: CustomField[] = normalized.fields;

  const fields: Partial<EventRec> = {
    title: input.title.trim() || "Untitled event",
    type: input.type,
    description: input.description,
    info: input.info,
    location: input.location,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    scheduleMode: input.scheduleMode,
    allowMultiSlot: input.scheduleMode === "slots" ? input.allowMultiSlot : false,
    slotsPrompt: input.scheduleMode === "slots" ? input.slotsPrompt.trim() : "",
    slots: input.scheduleMode === "slots" ? cleanSlots : [],
    capacity: input.capacity,
    rosterLimit: input.rosterLimit,
    waitlistEnabled: input.waitlistEnabled,
    allowGuests: input.allowGuests,
    maxGuests: input.maxGuests,
    collectGuestNames: input.collectGuestNames,
    inviteOnly: input.inviteOnly,
    allowlist: input.allowlist.map((e) => e.trim().toLowerCase()).filter(Boolean),
    inviteOnlyMessage: input.inviteOnlyMessage.trim(),
    customFields: cleanFields,
    pricingEnabled: input.pricingEnabled,
    pricing: input.pricingEnabled ? input.pricing.trim() : "",
    showRoster: input.showRoster,
    rosterStyle: input.rosterStyle,
    managers: input.managers.map((e) => e.trim().toLowerCase()).filter(Boolean),
    status: input.status,
    theme: parseTheme(input.theme),
    contactName: input.contactName?.trim() || null,
    contactEmail: input.contactEmail?.trim().toLowerCase() || null,
    rules: parseRules(input.rules),
  };
  const badWindow = fields.rules && windowError(fields.rules);
  if (badWindow) return { ok: false, error: badWindow };

  // A tournament is one date, a Member + Guest team, capacity in teams.
  if (input.type === "tournament") {
    Object.assign(fields, {
      scheduleMode: "single",
      allowMultiSlot: false,
      slotsPrompt: "",
      slots: [],
      rosterLimit: null,
      allowGuests: true,
      maxGuests: 1,
      collectGuestNames: true,
    } satisfies Partial<EventRec>);
  }

  const requestedSlug = input.slug ? slugify(input.slug) : "";

  async function slugTaken(slug: string, exceptId?: string): Promise<boolean> {
    let q = supa.from("events").select("id").eq("slug", slug).limit(1);
    if (exceptId) q = q.neq("id", exceptId);
    const { data } = await q;
    return (data?.length ?? 0) > 0;
  }

  let saved: EventRec;

  if (input.id) {
    const { data: existingRow, error: e1 } = await supa
      .from("events")
      .select("*")
      .eq("id", input.id)
      .maybeSingle();
    if (e1) throw e1;
    if (!existingRow) throw new Error("Event not found");

    // Saved teams are a pair or four players; once any are entered the size
    // can't change under them.
    const before = teamSize(rowToEvent(existingRow));
    if (input.type === "tournament" && before !== teamSize({ rules: fields.rules ?? null })) {
      const { count, error: e3 } = await supa
        .from("registrations")
        .select("id", { count: "exact", head: true })
        .eq("event_id", input.id)
        .neq("status", "cancelled");
      if (e3) throw e3;
      if ((count ?? 0) > 0)
        return {
          ok: false,
          error: "Teams are already entered, so the team size can't change. Make a new event instead.",
        };
    }

    // Tournament entries are stored as teams, everything else as single
    // registrants: once anyone has signed up, the type can't cross that line.
    if (crossesTournamentBoundary(existingRow.type as EventType, input.type)) {
      const { count, error: e2 } = await supa
        .from("registrations")
        .select("id", { count: "exact", head: true })
        .eq("event_id", input.id);
      if (e2) throw e2;
      if ((count ?? 0) > 0)
        return { ok: false, error: TYPE_SWITCH_BLOCKED };
    }

    let slug = existingRow.slug as string;
    if (requestedSlug && requestedSlug !== slug) {
      if (await slugTaken(requestedSlug, input.id))
        throw new Error(`The link "/e/${requestedSlug}" is already taken.`);
      slug = requestedSlug;
    }
    const { data, error } = await withLookFallback(
      { ...eventToRow(fields), slug },
      (row) => supa.from("events").update(row).eq("id", input.id!).select("*").single(),
    );
    if (error) throw error;
    saved = rowToEvent(data);
    await removeUnusedLogos(supa, saved);
  } else {
    let slug = requestedSlug || newSlug();
    if (requestedSlug && (await slugTaken(requestedSlug)))
      throw new Error(`The link "/e/${requestedSlug}" is already taken.`);
    while (await slugTaken(slug)) slug = newSlug();

    const { data, error } = await withLookFallback(
      {
        ...eventToRow(fields),
        slug,
        photos: [],
        gallery_mode: "slideshow",
        created_by: await currentEmail(),
      },
      (row) => supa.from("events").insert(row).select("*").single(),
    );
    if (error) throw error;
    saved = rowToEvent(data);
  }

  revalidatePath("/admin");
  revalidatePath("/admin/events");
  await promoteWaitlist(supa, saved.id);
  revalidatePath(`/admin/events/${saved.id}`);
  revalidatePath(`/events/e/${saved.slug}`);
  return { ok: true, event: saved };
}

export async function setEventStatus(
  id: string,
  status: "draft" | "open" | "closed",
): Promise<void> {
  await assertCanManageEvent(id);
  const supa = createAdminClient("events");
  const { data, error } = await supa
    .from("events")
    .update({ status })
    .eq("id", id)
    .select("slug")
    .single();
  if (error) throw error;
  revalidatePath("/admin");
  revalidatePath("/admin/events");
  revalidatePath(`/admin/events/${id}`);
  revalidatePath(`/events/e/${data.slug}`);
}

export async function deleteEvent(id: string): Promise<void> {
  await assertCanManageEvent(id);
  const supa = createAdminClient("events");
  // remove any stored photos for this event, then the row (registrations cascade)
  try {
    const { data: files } = await supa.storage.from(PHOTO_BUCKET).list(id);
    if (files?.length)
      await supa.storage
        .from(PHOTO_BUCKET)
        .remove(files.map((f) => `${id}/${f.name}`));
  } catch {
    /* ignore */
  }
  const { error } = await supa.from("events").delete().eq("id", id);
  if (error) throw error;
  revalidatePath("/admin");
  revalidatePath("/admin/events");
}

// ---------------------------------------------------------------------------
// Photos (Supabase Storage bucket "event-photos")
// ---------------------------------------------------------------------------

function storagePath(publicUrl: string): string | null {
  const marker = `/${PHOTO_BUCKET}/`;
  const i = publicUrl.indexOf(marker);
  return i === -1 ? null : publicUrl.slice(i + marker.length);
}

async function setPhotos(
  supa: ReturnType<typeof createAdminClient>,
  eventId: string,
  photos: string[],
): Promise<string[]> {
  const { error } = await supa
    .from("events")
    .update({ photos })
    .eq("id", eventId);
  if (error) throw error;
  return photos;
}

export async function uploadPhoto(
  eventId: string,
  formData: FormData,
): Promise<{ ok: boolean; photos?: string[]; error?: string }> {
  try {
    await assertCanManageEvent(eventId);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, error: "No file received." };
  if (file.size > 8 * 1024 * 1024)
    return { ok: false, error: "Please use an image under 8 MB." };

  const supa = createAdminClient("events");
  const ext = (file.name.split(".").pop() || "jpg")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const objectPath = `${eventId}/${newId()}.${ext || "jpg"}`;
  const buf = Buffer.from(await file.arrayBuffer());

  const { error: upErr } = await supa.storage
    .from(PHOTO_BUCKET)
    .upload(objectPath, buf, {
      contentType: file.type || "image/jpeg",
      upsert: false,
    });
  if (upErr) return { ok: false, error: upErr.message };

  const { data: pub } = supa.storage.from(PHOTO_BUCKET).getPublicUrl(objectPath);

  const { data: ev, error } = await supa
    .from("events")
    .select("photos")
    .eq("id", eventId)
    .single();
  if (error) return { ok: false, error: error.message };

  const photos = [...((ev.photos as string[]) ?? []), pub.publicUrl];
  await setPhotos(supa, eventId, photos);
  revalidatePath(`/admin/events/${eventId}`);
  return { ok: true, photos };
}

// Stores a logo for the event's look. The event only points at it once the
// organiser saves; files the look no longer uses are cleared on save.
export async function uploadLogo(
  eventId: string,
  formData: FormData,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    await assertCanManageEvent(eventId);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, error: "No file received." };
  const checked = logoUploadCheck(file.type, file.size);
  if (!checked.ok) return checked;
  const ext = checked.ext;

  const supa = createAdminClient("events");
  const objectPath = `${eventId}/logo-${newId()}.${ext}`;
  const { error } = await supa.storage
    .from(PHOTO_BUCKET)
    .upload(objectPath, Buffer.from(await file.arrayBuffer()), {
      contentType: file.type,
      upsert: false,
    });
  if (error) return { ok: false, error: error.message };
  const { data } = supa.storage.from(PHOTO_BUCKET).getPublicUrl(objectPath);
  return { ok: true, url: data.publicUrl };
}

async function removeUnusedLogos(
  supa: ReturnType<typeof createAdminClient>,
  ev: EventRec,
): Promise<void> {
  try {
    const { data: files } = await supa.storage.from(PHOTO_BUCKET).list(ev.id);
    const keep = ev.theme?.logo && "url" in ev.theme.logo ? ev.theme.logo.url : null;
    const stale = unusedLogoPaths((files ?? []).map((f) => f.name), keep);
    if (stale.length)
      await supa.storage.from(PHOTO_BUCKET).remove(stale.map((f) => `${ev.id}/${f}`));
  } catch {
    /* a stale logo file is harmless; never fail a save over it */
  }
}

export async function removePhoto(
  eventId: string,
  photoUrl: string,
): Promise<string[]> {
  await assertCanManageEvent(eventId);
  const supa = createAdminClient("events");
  const path = storagePath(photoUrl);
  if (path) await supa.storage.from(PHOTO_BUCKET).remove([path]).catch(() => {});
  const { data: ev } = await supa
    .from("events")
    .select("*")
    .eq("id", eventId)
    .single();
  const photos = ((ev?.photos as string[]) ?? []).filter((p) => p !== photoUrl);
  await setPhotos(supa, eventId, photos);
  // A look that pointed at this photo falls back to the first one.
  const theme = parseTheme(ev?.theme);
  if (theme?.heroPhoto === photoUrl) {
    delete theme.heroPhoto;
    delete theme.heroFocus;
    await supa.from("events").update({ theme }).eq("id", eventId);
  }
  revalidatePath(`/admin/events/${eventId}`);
  return photos;
}

export async function movePhoto(
  eventId: string,
  photoUrl: string,
  dir: -1 | 1,
): Promise<string[]> {
  await assertCanManageEvent(eventId);
  const supa = createAdminClient("events");
  const { data: ev } = await supa
    .from("events")
    .select("photos")
    .eq("id", eventId)
    .single();
  const photos = [...(((ev?.photos as string[]) ?? []))];
  const i = photos.indexOf(photoUrl);
  const j = i + dir;
  if (i !== -1 && j >= 0 && j < photos.length) {
    [photos[i], photos[j]] = [photos[j], photos[i]];
    await setPhotos(supa, eventId, photos);
  }
  revalidatePath(`/admin/events/${eventId}`);
  return photos;
}

export async function setGalleryMode(
  eventId: string,
  mode: GalleryMode,
): Promise<void> {
  await assertCanManageEvent(eventId);
  const supa = createAdminClient("events");
  const { data, error } = await supa
    .from("events")
    .update({ gallery_mode: mode })
    .eq("id", eventId)
    .select("slug")
    .single();
  if (error) throw error;
  revalidatePath(`/admin/events/${eventId}`);
  revalidatePath(`/events/e/${data.slug}`);
}

// ---------------------------------------------------------------------------
// Public registration
// ---------------------------------------------------------------------------

export interface RegisterInput {
  slug: string;
  name: string;
  email: string;
  phone: string;
  partySize: number;
  guestNames: string[];
  slotIds: string[];
  answers: Answers;
  // Tournaments only: the Member + Guest team. name/email are then taken from
  // the member; phone still comes from `phone`.
  team?: TeamInput;
}

export interface RegisterResult {
  ok: boolean;
  status?: RegStatus;
  error?: string;
  // set when this email already holds the sign-up, so the form can point the
  // person to "Manage my registration" instead of a second entry
  code?: "already_registered";
}

// Columns a tournament team writes, derived from a cleaned team.
function teamColumns(team: TeamInput) {
  const [member, guest] = team.players;
  return {
    name: member.name,
    email: member.email,
    party_size: 2,
    guest_names: [guest.name],
    players: team.players,
    answers: team.teamAnswers,
  };
}

// The event's public page, for the "change or cancel" link in emails.
async function eventPageUrl(slug: string): Promise<string | null> {
  try {
    const h = await headers();
    const origin = resolveOrigin({
      configured: process.env.NEXT_PUBLIC_SITE_URL,
      host: h.get("x-forwarded-host") ?? h.get("host"),
      proto: h.get("x-forwarded-proto"),
    });
    return `${origin}/events/e/${slug}`;
  } catch {
    return null; // no request to read the host from; the email goes without the link
  }
}

// Best-effort: tell the organisers someone signed up, changed or cancelled,
// when the event is set to (Email settings → "Tell the organisers"). Reads the
// event and registration fresh; never throws and never fails the member's action.
async function alertOrganisers(regId: string, kind: AlertKind): Promise<void> {
  try {
    const supa = createAdminClient("events");
    const { data: regRow } = await supa.from("registrations").select("*").eq("id", regId).maybeSingle();
    if (!regRow) return;
    const reg = rowToReg(regRow);
    const { data: evRow } = await supa.from("events").select("*").eq("id", reg.eventId).maybeSingle();
    if (!evRow) return;
    const ev = rowToEvent(evRow);
    if (!alertOn(ev.theme?.notify, kind)) return;
    const to = alertRecipients(ev, DEFAULT_CONTACT.email);
    if (!to.length) return;
    const page = await eventPageUrl(ev.slug);
    const roster = page ? page.replace(/\/events\/e\/[^/]+$/, `/admin/events/${ev.id}/roster`) : `/admin/events/${ev.id}/roster`;
    const { data: rows } = await supa.from("registrations").select("status, party_size, players").eq("event_id", ev.id);
    const confirmed = (rows ?? [])
      .filter((r) => r.status === "confirmed")
      .reduce((n, r) => n + (ev.type === "tournament" ? 1 : Number(r.party_size) || 1), 0);
    const msg = organiserAlert(ev, reg, kind, roster, { confirmed, capacity: ev.scheduleMode === "single" ? ev.capacity : null });
    for (const addr of to) {
      const err = await sendMail({ to: addr, ...msg });
      if (err) console.error(`Organiser alert (${kind}) for ${ev.title} to ${addr}: ${err}`);
    }
  } catch (e) {
    console.error("alertOrganisers", e);
  }
}

// Best-effort: send a sign-up's confirmation emails. Never throws and never
// fails the registration; any failure is logged and flagged on the row.
async function sendConfirmations(regId: string, mails: Mail[]): Promise<void> {
  try {
    const errors: string[] = [];
    for (const m of mails) {
      try {
        const err = await sendMail(m);
        if (err) errors.push(err);
      } catch (e) {
        errors.push(e instanceof Error ? e.message : String(e));
      }
    }
    if (errors.length === 0) return;
    console.error(`Confirmation email failed for registration ${regId}: ${errors.join("; ")}`);
    const supa = createAdminClient("events");
    const { error } = await supa
      .from("registrations")
      .update({ email_failed: true })
      .eq("id", regId);
    if (error)
      console.error(`Could not flag email_failed on ${regId}: ${error.message}`);
  } catch (e) {
    console.error(`Confirmation email crashed for ${regId}:`, e);
  }
}

// When a spot opens on an event that moves its waitlist up on its own (see
// events.rules.autoPromote), the next entries in line are confirmed and get
// the confirmation email. Safe to call after any change: it only acts when
// there's room. Never throws; a failure leaves the waitlist for staff.
async function promoteWaitlist(
  supa: ReturnType<typeof createAdminClient>,
  eventId: string,
): Promise<void> {
  try {
    const { data: evRow } = await supa.from("events").select("*").eq("id", eventId).maybeSingle();
    if (!evRow) return;
    const ev = rowToEvent(evRow);
    if (!ev.rules?.autoPromote || !ev.waitlistEnabled) return;
    const { data: rows } = await supa.from("registrations").select("*").eq("event_id", eventId);
    const next = promotable(ev, (rows ?? []).map(rowToReg));
    if (next.length === 0) return;
    const url = await eventPageUrl(ev.slug);
    for (const r of next) {
      const { data: moved } = await supa
        .from("registrations")
        .update({ status: "confirmed" })
        .eq("id", r.id)
        .eq("status", "waitlist") // someone else may have moved it already
        .select("id");
      if (!moved?.length) continue;
      const mails = r.players
        ? teamEmails(ev, r.players, r.answers, "confirmed", url)
        : [
            signupEmail(
              ev,
              {
                name: r.name,
                email: r.email,
                partySize: r.partySize,
                guestNames: r.guestNames,
                slotIds: r.slotIds,
                answers: r.answers,
              },
              "confirmed",
              url,
            ),
          ];
      await sendConfirmations(r.id, mails);
    }
    revalidatePath(`/events/e/${ev.slug}`);
  } catch (e) {
    console.error("promoteWaitlist", e);
  }
}

// The member's and the guest's emails for a tournament team.
async function sendTeamConfirmation(
  regId: string,
  event: EventRec,
  team: TeamInput,
  status: "confirmed" | "waitlist",
): Promise<void> {
  const url = await eventPageUrl(event.slug);
  await sendConfirmations(regId, teamEmails(event, team.players, team.teamAnswers, status, url));
}

export async function register(input: RegisterInput): Promise<RegisterResult> {
  const name = String(input.name ?? "").trim();
  const email = String(input.email ?? "").trim().toLowerCase();
  // Tournament entries carry their names and emails in `team` instead.
  if (input.team === undefined) {
    if (!name) return { ok: false, error: "Please enter your name." };
    if (!email || !email.includes("@"))
      return { ok: false, error: "Please enter a valid email." };
  }

  const supa = createAdminClient("events");
  const { data: evRow, error: evErr } = await supa
    .from("events")
    .select("*")
    .eq("slug", input.slug)
    .maybeSingle();
  if (evErr) return { ok: false, error: "Something went wrong." };
  if (!evRow) return { ok: false, error: "Event not found." };
  const ev = rowToEvent(evRow);

  const now = new Date();
  const phase = signupPhase(ev, now);
  if (phase === "soon")
    return { ok: false, error: `${windowNote(ev, now)?.text ?? "Sign-ups haven't opened yet"}.` };
  if (phase === "deadline")
    return { ok: false, error: "The entry deadline has passed, so sign-ups are closed." };
  if (phase !== "open")
    return { ok: false, error: "Registration for this event is closed." };
  if (ev.type === "tournament") return registerTeam(supa, ev, input);

  if (!name) return { ok: false, error: "Please enter your name." };
  if (!email || !email.includes("@"))
    return { ok: false, error: "Please enter a valid email." };
  if (ev.inviteOnly && !ev.allowlist.includes(email))
    return {
      ok: false,
      error:
        ev.inviteOnlyMessage ||
        "This event is invite-only and that email isn't on the list.",
    };
  const missing = missingRequired(
    ev.customFields,
    coerceAnswers(input.answers),
    "all",
  );
  if (missing) return { ok: false, error: `Please answer: ${missing.label}` };

  const { data: regRows } = await supa
    .from("registrations")
    .select("*")
    .eq("event_id", ev.id);
  const regs: Registration[] = (regRows ?? []).map(rowToReg);

  const partySize = Math.max(1, Math.floor(input.partySize || 1));

  // Program roster cap — counts unique people (registrant + guests) across the
  // whole event. Someone already on the roster may keep adding dates; a NEW
  // person is turned away once the cap is reached.
  if (ev.rosterLimit != null && !onRoster(regs, email)) {
    if (rosterCount(regs) + partySize > ev.rosterLimit) {
      return {
        ok: false,
        error:
          `Sorry — this program's roster is full. Please email ${whoToEmail(ev)} to be added to a waiting list.`,
      };
    }
  }

  let slotIds: string[] = [];
  if (ev.scheduleMode === "slots") {
    const chosen = input.slotIds.filter((id) =>
      ev.slots.some((s) => s.id === id),
    );
    if (chosen.length === 0)
      return { ok: false, error: "Please choose at least one date/time." };
    if (!ev.allowMultiSlot && chosen.length > 1)
      return { ok: false, error: "Please choose just one option." };
    slotIds = chosen;
  }

  // No double sign-ups: an email with a live sign-up is pointed to Manage.
  const already = existingSignup(ev, regs, email, slotIds);
  if (already) {
    const held =
      ev.scheduleMode === "slots"
        ? ev.slots.filter((x) => already.slotIds.includes(x.id) && slotIds.includes(x.id))
        : [];
    return {
      ok: false,
      code: "already_registered",
      error:
        (held.length
          ? `That email is already signed up for ${held.map(formatSlot).join(", ")}.`
          : "That email is already signed up for this event.") +
        " To change your sign-up or cancel, use “Manage my registration” below.",
    };
  }

  let status: RegStatus;
  if (ev.scheduleMode === "slots") {
    const allFit = slotIds.every((id) => {
      const a = availability(ev, regs, id);
      return a.capacity == null || partySize <= (a.remaining ?? Infinity);
    });
    if (allFit) status = "confirmed";
    else if (ev.waitlistEnabled) status = "waitlist";
    else return { ok: false, error: "Sorry, that option is full." };
  } else {
    const a = availability(ev, regs, null);
    if (a.capacity == null || partySize <= (a.remaining ?? Infinity))
      status = "confirmed";
    else if (ev.waitlistEnabled) status = "waitlist";
    else
      return {
        ok: false,
        error: a.remaining
          ? `Only ${a.remaining} spot(s) left — too few for a party of ${partySize}.`
          : "Sorry, this event is full.",
      };
  }

  const guestNames = input.guestNames
    .map((g) => g.trim())
    .filter(Boolean)
    .slice(0, Math.max(0, partySize - 1));
  const answers = coerceAnswers(input.answers);
  const { data: inserted, error: insErr } = await supa
    .from("registrations")
    .insert({
      event_id: ev.id,
      name,
      email,
      phone: input.phone.trim(),
      party_size: partySize,
      guest_names: guestNames,
      slot_ids: slotIds,
      answers: input.answers,
      status,
    })
    .select("id")
    .single();
  if (insErr || !inserted) return { ok: false, error: "Could not save your registration." };

  const url = await eventPageUrl(ev.slug);
  await sendConfirmations(inserted.id as string, [
    signupEmail(
      ev,
      { name, email, partySize, guestNames, slotIds, answers },
      status === "waitlist" ? "waitlist" : "confirmed",
      url,
    ),
  ]);
  await alertOrganisers(inserted.id as string, "signup");

  revalidatePath(`/events/e/${input.slug}`);
  return { ok: true, status };
}

// register() for a tournament: one Member + Guest team, capacity in teams.
async function registerTeam(
  supa: ReturnType<typeof createAdminClient>,
  ev: EventRec,
  input: RegisterInput,
): Promise<RegisterResult> {
  const team = cleanTeam(coerceTeam(input.team, teamSize(ev)), ev.customFields);
  const invalid = validateTeam(ev, team, { enforceRequired: true });
  if (invalid) return { ok: false, error: invalid };
  const member = team.players[0];
  if (ev.inviteOnly && !ev.allowlist.includes(member.email))
    return {
      ok: false,
      error:
        ev.inviteOnlyMessage ||
        "This event is invite-only and that email isn't on the list.",
    };

  const { data: regRows, error: regErr } = await supa
    .from("registrations")
    .select("*")
    .eq("event_id", ev.id);
  if (regErr) return { ok: false, error: "Something went wrong." };
  const regs: Registration[] = (regRows ?? []).map(rowToReg);

  const dup = findDuplicate(regs, team);
  if (dup) return { ok: false, error: duplicateMessage(dup, eventContact(ev)) };

  // availability() counts teams for a tournament; there's no roster cap.
  const a = availability(ev, regs, null);
  let status: "confirmed" | "waitlist";
  if (a.capacity == null || (a.remaining ?? Infinity) >= 1) status = "confirmed";
  else if (ev.waitlistEnabled) status = "waitlist";
  else return { ok: false, error: "Sorry, this event is full." };

  const { data, error: insErr } = await supa
    .from("registrations")
    .insert({
      event_id: ev.id,
      ...teamColumns(team),
      phone: String(input.phone ?? "").trim(),
      slot_ids: [],
      status,
    })
    .select("id")
    .single();
  if (insErr || !data) {
    console.error("registerTeam: insert failed", insErr);
    return { ok: false, error: "Could not save your registration." };
  }

  await sendTeamConfirmation(data.id as string, ev, team, status);
  await alertOrganisers(data.id as string, "signup");

  revalidatePath(`/events/e/${input.slug}`);
  return { ok: true, status };
}

// ---------------------------------------------------------------------------
// Self-service (public): an attendee looks up and cancels their own sign-up.
// Identified by the email they registered with (club context — no login).
// ---------------------------------------------------------------------------

export interface MyRegistration {
  id: string;
  name: string;
  status: RegStatus;
  partySize: number;
  slots: { id: string; label: string }[]; // resolved slot labels (series)
  // Full detail so an attendee can edit their own sign-up.
  phone: string;
  guestNames: string[];
  slotIds: string[];
  answers: Answers;
  players: Player[] | null; // tournament team; null for other event types
}

export async function lookupMyRegistrations(
  slug: string,
  email: string,
): Promise<{ ok: boolean; registrations?: MyRegistration[]; error?: string }> {
  const e = email.trim().toLowerCase();
  if (!e || !e.includes("@"))
    return { ok: false, error: "Please enter the email you registered with." };

  const supa = createAdminClient("events");
  const { data: evRow } = await supa
    .from("events")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (!evRow) return { ok: false, error: "Event not found." };
  const ev = rowToEvent(evRow);

  const { data: regRows } = await supa
    .from("registrations")
    .select("*")
    .eq("event_id", ev.id)
    .eq("email", e);
  const regs = (regRows ?? [])
    .map(rowToReg)
    .filter((r) => r.status !== "cancelled");

  return {
    ok: true,
    registrations: regs.map((r) => ({
      id: r.id,
      name: r.name,
      status: r.status,
      partySize: r.partySize,
      slots: r.slotIds
        .map((id) => ev.slots.find((s) => s.id === id))
        .filter((s): s is NonNullable<typeof s> => !!s)
        .map((s) => ({ id: s.id, label: formatSlot(s) })),
      phone: r.phone,
      guestNames: r.guestNames,
      slotIds: r.slotIds,
      answers: r.answers,
      players: r.players,
    })),
  };
}

// ---------------------------------------------------------------------------
// Attendee self-service edit. Same email-match check as the other self-service
// actions. Unlike a staff edit this DOES respect capacity: newly added dates
// must have room, and growing the party must fit the program roster cap.
// ---------------------------------------------------------------------------

export interface MyRegistrationEdit {
  name: string;
  phone: string;
  partySize: number;
  guestNames: string[];
  slotIds: string[];
  answers: Answers;
  // Tournaments only: the edited team (name comes from the member).
  team?: TeamInput;
}

export async function updateMyRegistration(
  slug: string,
  email: string,
  regId: string,
  input: MyRegistrationEdit,
): Promise<{ ok: boolean; error?: string }> {
  const e = email.trim().toLowerCase();
  const name = String(input.name ?? "").trim();
  if (input.team === undefined && !name)
    return { ok: false, error: "Please enter your name." };

  const supa = createAdminClient("events");
  const { data: evRow } = await supa
    .from("events")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (!evRow) return { ok: false, error: "Event not found." };
  const ev = rowToEvent(evRow);
  const locked = selfServiceError(ev, new Date());
  if (locked) return { ok: false, error: locked };

  const { data: allRows } = await supa
    .from("registrations")
    .select("*")
    .eq("event_id", ev.id);
  const all: Registration[] = (allRows ?? []).map(rowToReg);

  const mine = all.find((r) => r.id === regId);
  if (!mine || mine.email.trim().toLowerCase() !== e)
    return { ok: false, error: "That registration wasn't found for that email." };

  if (ev.type === "tournament") {
    const team = cleanTeam(coerceTeam(input.team, teamSize(ev)), ev.customFields);
    const invalid = validateTeam(ev, team, { enforceRequired: true });
    if (invalid) return { ok: false, error: invalid };
    if (team.players[0].email !== mine.email.trim().toLowerCase())
      return {
        ok: false,
        error: "To change the member's email, contact the golf shop.",
      };
    const dup = findDuplicate(all, team, regId);
    if (dup) return { ok: false, error: duplicateMessage(dup, eventContact(ev)) };

    // email is unchanged (checked above). No emails are re-sent on edits.
    const { error } = await supa
      .from("registrations")
      .update({ ...teamColumns(team), phone: String(input.phone ?? "").trim() })
      .eq("id", regId);
    if (error) return { ok: false, error: "Could not save your changes." };
    await alertOrganisers(regId, "change");

    revalidatePath(`/events/e/${slug}`);
    await promoteWaitlist(supa, ev.id);
    revalidatePath(`/admin/events/${ev.id}`);
    revalidatePath(`/admin/events/${ev.id}/roster`);
    return { ok: true };
  }
  if (!name) return { ok: false, error: "Please enter your name." };

  const partySize = Math.max(1, Math.floor(input.partySize || 1));
  if (ev.allowGuests === false && partySize > 1)
    return { ok: false, error: "Guests aren't allowed for this event." };
  if (ev.maxGuests != null && partySize - 1 > ev.maxGuests)
    return { ok: false, error: `You can bring at most ${ev.maxGuests} guest(s).` };

  // Only the chosen slots that actually exist on the event.
  const slotIds = input.slotIds.filter((id) => ev.slots.some((s) => s.id === id));
  if (ev.scheduleMode === "slots") {
    if (slotIds.length === 0)
      return { ok: false, error: "Please keep at least one date, or cancel instead." };
    if (!ev.allowMultiSlot && slotIds.length > 1)
      return { ok: false, error: "Please choose just one date." };
  }

  // Everyone else's confirmed sign-ups — the baseline for capacity checks.
  const others = all.filter((r) => r.id !== regId);

  // Newly added dates must have room for this party.
  const added = slotIds.filter((id) => !mine.slotIds.includes(id));
  for (const id of added) {
    const a = availability(ev, others, id);
    if (a.capacity != null && partySize > (a.remaining ?? 0)) {
      const slot = ev.slots.find((s) => s.id === id);
      return {
        ok: false,
        error: `${slot ? formatSlot(slot) : "That date"} is full — please email ${whoToEmail(ev)}.`,
      };
    }
  }

  // Growing the party must still fit the program roster cap.
  if (ev.rosterLimit != null && partySize > mine.partySize) {
    if (rosterCount(others) + partySize > ev.rosterLimit)
      return {
        ok: false,
        error:
          `The roster is full — please email ${whoToEmail(ev)} to add anyone else.`,
      };
  }

  const { error } = await supa
    .from("registrations")
    .update({
      name,
      phone: input.phone.trim(),
      party_size: partySize,
      guest_names: input.guestNames
        .map((g) => g.trim())
        .filter(Boolean)
        .slice(0, Math.max(0, partySize - 1)),
      slot_ids: slotIds,
      answers: input.answers,
    })
    .eq("id", regId);
  if (error) return { ok: false, error: "Could not save your changes." };
  await alertOrganisers(regId, "change");

  revalidatePath(`/events/e/${slug}`);
  await promoteWaitlist(supa, ev.id);
  revalidatePath(`/admin/events/${ev.id}`);
  revalidatePath(`/admin/events/${ev.id}/roster`);
  return { ok: true };
}

// After the entry deadline, members change or withdraw through the event's
// contact unless the event allows otherwise. (A hand-closed event still lets
// people withdraw, as it always has.)
async function deadlineLock(
  supa: ReturnType<typeof createAdminClient>,
  slug: string,
): Promise<string | null> {
  const { data } = await supa.from("events").select("*").eq("slug", slug).maybeSingle();
  if (!data) return null;
  const ev = rowToEvent(data);
  const now = new Date();
  return signupPhase(ev, now) === "deadline" ? selfServiceError(ev, now) : null;
}

// Cancel an entire registration (verifies the email matches).
export async function cancelMyRegistration(
  slug: string,
  email: string,
  regId: string,
): Promise<{ ok: boolean; error?: string }> {
  const e = email.trim().toLowerCase();
  const supa = createAdminClient("events");
  const { data: reg } = await supa
    .from("registrations")
    .select("id,email,event_id")
    .eq("id", regId)
    .maybeSingle();
  if (!reg || reg.email !== e)
    return { ok: false, error: "That registration wasn't found for that email." };
  const locked = await deadlineLock(supa, slug);
  if (locked) return { ok: false, error: locked };
  const { error } = await supa
    .from("registrations")
    .update({ status: "cancelled" })
    .eq("id", regId);
  if (error) return { ok: false, error: "Could not cancel. Please try again." };
  await alertOrganisers(regId, "cancel");
  await promoteWaitlist(supa, reg.event_id as string);
  revalidatePath(`/events/e/${slug}`);
  return { ok: true };
}

// Drop a single date from a series registration (removes one slot). If it was
// the only slot, the whole registration is cancelled.
export async function dropMySlot(
  slug: string,
  email: string,
  regId: string,
  slotId: string,
): Promise<{ ok: boolean; error?: string }> {
  const e = email.trim().toLowerCase();
  const supa = createAdminClient("events");
  const { data: reg } = await supa
    .from("registrations")
    .select("id,email,slot_ids")
    .eq("id", regId)
    .maybeSingle();
  if (!reg || reg.email !== e)
    return { ok: false, error: "That registration wasn't found for that email." };
  const locked = await deadlineLock(supa, slug);
  if (locked) return { ok: false, error: locked };

  const remaining = ((reg.slot_ids as string[]) ?? []).filter(
    (id) => id !== slotId,
  );
  const patch =
    remaining.length === 0
      ? { status: "cancelled" as RegStatus }
      : { slot_ids: remaining };
  const { error } = await supa
    .from("registrations")
    .update(patch)
    .eq("id", regId);
  if (error) return { ok: false, error: "Could not update. Please try again." };
  await alertOrganisers(regId, remaining.length === 0 ? "cancel" : "change");
  revalidatePath(`/events/e/${slug}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Manage registrations (admin)
// ---------------------------------------------------------------------------

export async function setRegStatus(
  regId: string,
  status: RegStatus,
): Promise<{ ok: boolean; error?: string }> {
  try {
    await assertCanManageRegistration(regId);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const supa = createAdminClient("events");

  const { data: row, error: rowErr } = await supa
    .from("registrations")
    .select("*")
    .eq("id", regId)
    .maybeSingle();
  if (rowErr) return { ok: false, error: rowErr.message };
  if (!row) return { ok: false, error: "Registration not found." };
  const reg = rowToReg(row);

  // Restoring a cancelled team: its players may have entered another team
  // while it was cancelled, so check before putting it back on the list.
  if (reg.players && needsDuplicateCheck(reg.status, status)) {
    const { data: evRow, error: evErr } = await supa
      .from("events")
      .select("type")
      .eq("id", reg.eventId)
      .maybeSingle();
    if (evErr) return { ok: false, error: evErr.message };
    if (evRow?.type === "tournament") {
      const { data: regRows, error: regErr } = await supa
        .from("registrations")
        .select("*")
        .eq("event_id", reg.eventId);
      if (regErr) return { ok: false, error: regErr.message };
      const dup = findDuplicate(
        (regRows ?? []).map(rowToReg),
        { players: reg.players, teamAnswers: {} },
        regId,
      );
      if (dup) return { ok: false, error: duplicateMessage(dup, null) };
    }
  }

  const { error } = await supa
    .from("registrations")
    .update({ status })
    .eq("id", regId);
  if (error) return { ok: false, error: error.message };
  // a cancellation frees a spot; moving someone to the waitlist by hand is deliberate
  if (status === "cancelled") await promoteWaitlist(supa, reg.eventId);
  revalidatePath(`/admin/events/${reg.eventId}`);
  return { ok: true };
}

// Full staff edit of an existing sign-up. Unlike the public register() path this
// deliberately does NOT enforce capacity or the roster cap — staff are making a
// judgement call (squeezing someone in, fixing a typo, moving a date).
export interface RegistrationEdit {
  id: string;
  name: string;
  email: string;
  phone: string;
  partySize: number;
  guestNames: string[];
  slotIds: string[];
  answers: Answers;
  status: RegStatus;
  // Tournaments only: the edited team (name/email derive from the member).
  team?: TeamInput;
}

export async function updateRegistration(
  input: RegistrationEdit,
): Promise<{ ok: boolean; error?: string }> {
  try {
    await assertCanManageRegistration(input.id);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const supa = createAdminClient("events");

  const { data: regRow, error: regErr } = await supa
    .from("registrations")
    .select("event_id")
    .eq("id", input.id)
    .maybeSingle();
  if (regErr) return { ok: false, error: regErr.message };
  if (!regRow) return { ok: false, error: "Registration not found." };
  const { data: evRow, error: evErr } = await supa
    .from("events")
    .select("*")
    .eq("id", regRow.event_id)
    .maybeSingle();
  if (evErr) return { ok: false, error: evErr.message };
  if (!evRow) return { ok: false, error: "Event not found." };
  const ev = rowToEvent(evRow);
  if (ev.type === "tournament") return updateTeamRegistration(supa, ev, input);

  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name) return { ok: false, error: "Please enter a name." };
  if (!email || !email.includes("@"))
    return { ok: false, error: "Please enter a valid email." };

  const partySize = Math.max(1, Math.floor(input.partySize || 1));

  const { data, error } = await supa
    .from("registrations")
    .update({
      name,
      email,
      phone: input.phone.trim(),
      party_size: partySize,
      guest_names: input.guestNames
        .map((g) => g.trim())
        .filter(Boolean)
        .slice(0, Math.max(0, partySize - 1)),
      slot_ids: input.slotIds,
      answers: input.answers,
      status: input.status,
    })
    .eq("id", input.id)
    .select("event_id")
    .single();
  if (error) return { ok: false, error: error.message };

  if (input.status !== "waitlist") await promoteWaitlist(supa, data.event_id);
  revalidatePath(`/admin/events/${data.event_id}`);
  revalidatePath(`/admin/events/${data.event_id}/roster`);
  return { ok: true };
}

// Staff edit of a tournament team: skips Required and capacity, but still
// checks name/email/GHIN and duplicates.
async function updateTeamRegistration(
  supa: ReturnType<typeof createAdminClient>,
  ev: EventRec,
  input: RegistrationEdit,
): Promise<{ ok: boolean; error?: string }> {
  const { data: regRows, error: regErr } = await supa
    .from("registrations")
    .select("*")
    .eq("event_id", ev.id);
  if (regErr) return { ok: false, error: regErr.message };
  const regs: Registration[] = (regRows ?? []).map(rowToReg);

  const team = cleanTeam(coerceTeam(input.team, teamSize(ev)), ev.customFields);
  const invalid = validateTeam(ev, team, { enforceRequired: false });
  if (invalid) return { ok: false, error: invalid };
  // A team being cancelled can't clash with anyone, so don't block the save.
  if (input.status !== "cancelled") {
    const dup = findDuplicate(regs, team, input.id);
    if (dup) return { ok: false, error: duplicateMessage(dup, null) };
  }

  const { error } = await supa
    .from("registrations")
    .update({
      ...teamColumns(team),
      phone: String(input.phone ?? "").trim(),
      status: input.status,
    })
    .eq("id", input.id);
  if (error) return { ok: false, error: error.message };

  if (input.status !== "waitlist") await promoteWaitlist(supa, ev.id);
  revalidatePath(`/admin/events/${ev.id}`);
  revalidatePath(`/admin/events/${ev.id}/roster`);
  return { ok: true };
}

// Staff add a team directly: confirmed, ignoring capacity and Required.
export async function adminAddTeam(
  eventId: string,
  team: TeamInput,
  phone: string,
  sendEmails: boolean,
): Promise<{ ok: boolean; error?: string }> {
  try {
    await assertCanManageEvent(eventId);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const supa = createAdminClient("events");
  const { data: evRow, error: evErr } = await supa
    .from("events")
    .select("*")
    .eq("id", eventId)
    .maybeSingle();
  if (evErr) return { ok: false, error: evErr.message };
  if (!evRow) return { ok: false, error: "Event not found." };
  const ev = rowToEvent(evRow);
  if (ev.type !== "tournament")
    return { ok: false, error: "Teams can only be added to a tournament." };

  const clean = cleanTeam(coerceTeam(team, teamSize(ev)), ev.customFields);
  const invalid = validateTeam(ev, clean, { enforceRequired: false });
  if (invalid) return { ok: false, error: invalid };

  const { data: regRows, error: regErr } = await supa
    .from("registrations")
    .select("*")
    .eq("event_id", ev.id);
  if (regErr) return { ok: false, error: regErr.message };
  const dup = findDuplicate((regRows ?? []).map(rowToReg), clean);
  if (dup) return { ok: false, error: duplicateMessage(dup, null) };

  const { data, error } = await supa
    .from("registrations")
    .insert({
      event_id: ev.id,
      ...teamColumns(clean),
      phone: String(phone ?? "").trim(),
      slot_ids: [],
      status: "confirmed",
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("adminAddTeam: insert failed", error);
    return { ok: false, error: error?.message ?? "Could not add the team." };
  }

  if (sendEmails === true)
    await sendTeamConfirmation(data.id as string, ev, clean, "confirmed");

  revalidatePath(`/admin/events/${eventId}`);
  revalidatePath(`/admin/events/${eventId}/roster`);
  revalidatePath(`/events/e/${ev.slug}`);
  return { ok: true };
}

export async function deleteRegistration(regId: string): Promise<void> {
  await assertCanManageRegistration(regId);
  const supa = createAdminClient("events");
  const { data, error } = await supa
    .from("registrations")
    .delete()
    .eq("id", regId)
    .select("event_id")
    .single();
  if (error) throw error;
  await promoteWaitlist(supa, data.event_id);
  revalidatePath(`/admin/events/${data.event_id}`);
}

/**
 * Save only the confirmation email's words (subject, opening line, message,
 * sign-off) from the Manage page, leaving the rest of the event as it is.
 */
export async function saveEmailWording(
  eventId: string,
  words: EmailWords,
  notify?: OrganiserNotify,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await assertCanManageEvent(eventId);
    const supa = createAdminClient("events");
    const { data: row, error: readErr } = await supa
      .from("events")
      .select("theme, slug")
      .eq("id", eventId)
      .single();
    if (readErr || !row) return { ok: false, error: "That event no longer exists." };
    const theme = withEmailWording(parseTheme(row.theme), words, notify);
    const { error } = await supa.from("events").update({ theme }).eq("id", eventId);
    if (error) return { ok: false, error: "Could not save the email. Please try again." };
    revalidatePath(`/admin/events/${eventId}`);
    revalidatePath(`/admin/events/${eventId}/edit`);
    revalidatePath(`/events/e/${row.slug}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save the email." };
  }
}
