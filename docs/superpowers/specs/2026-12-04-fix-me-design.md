# Fix Me: work orders, equipment and scheduled upkeep

Date: 2026-12-04 · Owner: Ian Johnson

## Why

Things break every day in the cart barn, the golf shop and the clubhouse: a
cart that won't charge, a leaking ice machine, a dead POS printer, a locker
room door that won't latch. Today those reports travel by group text, hallway
conversation and sticky note. Nobody can see what's open, who owns it, or
whether it was ever fixed, and the same problem gets reported three times or
not at all. Recurring upkeep (filters, battery water, cart service) lives in
someone's head.

Most of what this needs already exists in this app (staff sign-in, per-app
roles, web push, email, Supabase storage, Vercel cron), so Pasatiempo can have
its own version as a hub app, shaped to the club and owned outright.

## Decisions (Ian, 2026-12-04) — these override anything below

- **Name:** "Fix Me" everywhere (hub tile and phone icon). Own name, own icon
  (club crest on an olive tile); no other product's names or logos.
- **Look:** matches the Club Hub (palette, crest, serif headings).
- **Reporting:** one screen, start anywhere — photo, description, area or
  equipment; only "what's wrong" is required. "Report a problem with this" on
  every equipment page. "Me too" adds to an existing open job.
- **Reporters see every job.** Urgent alerts go out at any hour.
- **People:** Ian as admin to start; others added from People & access.
- **Priority:** four levels (Urgent, High, Normal, Low). Settings set the
  default due date per priority (0 / 1 / 7 / 30 days).
- **Recurring jobs:** a full repeat builder (`lib/maintenance/schedule.ts`):
  every N days/weeks/months/years, chosen weekdays, a date or "2nd Tuesday",
  yearly on a date, seasonal months, and per job whether the next one counts
  from the calendar or from when the last was done; plus a Planner calendar.
- **Summary email:** settings page (off / daily / weekly, day, recipients, what
  it includes). Starts weekly on Mondays.
- **Database:** Ian reviews the code, then the migration is run on the live hub
  database.
- **v1 scope:** work orders + photos + alerts, equipment, recurring jobs.
  QR stickers and a vendor directory come later.

## What this is (and isn't)

- **It is a new hub app, "Fix Me"** (internal key `maintenance`), at `/admin/fix-me`, installable
  on a phone as its own home-screen app (PWA).
- **Who uses it (v1):** select staff with hub logins. Reporters (department
  leads and trusted staff in the cart barn, golf shop and clubhouse/F&B), the
  one maintenance team that fixes things, and admins (Ian, Ken). More reporters
  are added over time from People & access.
- **Areas in scope:** cart barn / outside services, golf shop, clubhouse and
  F&B. Course maintenance (the superintendent's crew) is out.
- **Success:** a shop attendant photographs a broken display, sends it in under
  30 seconds, the maintenance tech's phone buzzes, and the attendant can see it
  go In progress and then Done without asking anyone. Recurring jobs show up on
  their own the morning they're due.

### Goals
1. Work orders: report with photo, area and urgency; assign; move through
   statuses; comments; automatic activity history.
2. Alerts: web push and email to the right people on new, assigned, changed
   and commented work orders, plus a morning summary for the maintenance team.
3. Equipment ("Items"): records with location, make/model/serial, warranty,
   vendor contact and the full repair history built from work orders. CSV
   import for big lists (the cart fleet).
4. Scheduled maintenance: recurring jobs that create their own work orders on
   schedule, with a view of what's due next and who owns it.
5. Phone-first screens for reporting and working jobs; a desktop table view for
   admins.
6. A hub tile showing open, urgent and overdue counts.

### Non-goals (v1)
- QR stickers and the no-login report page (planned next; see Later).
- Member or guest reporting of any kind.
- Vendor directory as its own list. v1 keeps vendor name and phone on each item.
- Parts inventory, labour hours, costs, purchase orders or invoices.
- SMS alerts (the caddie SMS setup stays caddie-only for now).
- Native App Store / Google Play apps.
- Course maintenance and the superintendent's crew.
- Offline mode. A report needs signal to send (same choice as the caddie
  portal: stale data is worse than none).

### Anti-goals (a failure even if it "works")
- Reporting takes longer than sending a text. If the form needs more than a
  photo, an area, one line and an urgency, people go back to texting.
- An urgent safety problem (gas smell, flooding, exposed wiring) sits unseen
  because the alert went only to email.
- A recurring job creates two work orders for the same due date, or silently
  stops creating them.
- A reporter can reassign, close or delete someone else's work order.
- Photos are publicly guessable URLs.
- Anything here moves a button in another app (shared CSS, shared push code).

## Constraints (from the code today)

- **Hub and roles:** apps are declared in `lib/hub/apps.ts`; grants live in
  `hub.access`, guarded by the `access_check` constraint, which each new app's
  migration drops and re-adds with its pairs (pattern:
  `supabase/migration-shootout.sql`). Pages call `requireApp()`, server actions
  call `assertApp()` (`lib/hub/access.ts`). A super admin gets the top role.
- **Schema per app:** each app has its own Postgres schema and a section entry
  in `lib/sections.ts`; server code uses `createAdminClient("<section>")`
  (service role, schema-pinned). New schema must be added to Settings → API →
  Exposed schemas in the hub project (`whzelknn…`).
- **Migrations** are hand-run SQL files in `supabase/`.
- **Proxy:** anything under `/admin` already requires a signed-in Supabase user
  (`proxy.ts`), which is what we want here.
- **Push:** `lib/caddie/push.ts` + `public/caddie-sw.js` + `caddie.webmanifest`
  already do VAPID web push, scoped to `/caddie`. Caddies are not Auth users, so
  their subscriptions are keyed by caddie id. iPhones only deliver push after
  the app is added to the home screen.
- **Email:** `lib/mail.ts` (nodemailer over M365 SMTP, `noreply@pasatiempo.com`).
  It no-ops when SMTP isn't configured, and callers say so.
- **Photos:** events use the Supabase Storage bucket `event-photos` with public
  URLs (`lib/events/actions.ts`). Server actions accept up to 3 MB
  (`next.config.ts`); a phone photo is 3–12 MB, often HEIC.
- **Cron:** Vercel crons in `vercel.json` (`/api/cron/merch`, `/api/cron/lessons`)
  guarded by `CRON_SECRET`; the caddie app also uses pg_cron
  (`migration-caddie-pg-cron.sql`).
- **Activity log:** `lib/hub/log.ts` (`hub.activity`) for admin-level changes;
  `ActivityApp` needs `"maintenance"` added.
- **Tests:** Vitest, pure logic in `lib/<app>/*.test.ts`.
- **Look:** the hub palette (`app/hub.css`): olive `#4b5a33`, deep olive
  `#2f3a20`, sand `#b8966a`, sombrero red `#b3262c`, cream `#f6f2e9`, paper
  `#fffdf8`, ink `#1f2419`, line `#e4dccb`. Red is used once.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | A new hub app inside pasatiempo-app, with its own schema, PWA scope and roles. | Reuses sign-in, People & access, push, mail, storage, cron and the hub look. One more tile, not one more login. No monthly fee. Ian owns the roadmap (QR stickers, member reporting, Spanish). |
| B | Subscribe to an off-the-shelf work order app. | Live quickly, but a monthly fee, a separate login and data silo, and no tie-in to the hub or Ian's other tools. |
| C | Build it into pasatiempo-scheduler. | Shares the staff list, but that app has its own Supabase project and sign-in; the hub is where per-app roles already live. |

Ian picked **A**.

## Design

### Roles (`hub.access`, app `maintenance`)

| Role | Who | Can |
|---|---|---|
| `admin` | Ian, Ken, the maintenance lead | Everything: assign, close, delete, items, schedules, CSV import, People for this app. |
| `tech` | The maintenance team | See all work orders; take or be assigned jobs; change status; comment; create work orders; edit items. |
| `reporter` | Selected department staff | Create work orders; see all open work orders (so they spot duplicates); comment on any; edit or cancel only their own while still Open. |

A super admin is `admin` automatically. Reporters see everything on purpose:
the cheapest duplicate check is seeing that the ice machine is already on the
list.

### Data model (schema `maintenance`)

```
areas            id, name, department ('cart_barn'|'golf_shop'|'clubhouse'),
                 sort, active
                 -- seeded: Cart barn, Bag room, Range, Golf shop floor,
                 -- Shop office, Kitchen, Restaurant, Bar, Men's locker room,
                 -- Women's locker room, Clubhouse exterior, … (Ian confirms)

items            id, name, area_id, category ('cart'|'kitchen'|'pos_it'|
                 'hvac_plumbing'|'fixture'|'other'), tag (e.g. cart number "42"),
                 make, model, serial, purchased_on, warranty_ends_on,
                 warranty_notes, vendor_name, vendor_phone, vendor_email,
                 notes, photo_path, active, created_at, created_by

work_orders      id, number (serial, shown as #1042), title, details,
                 area_id, spot (free text, "under the ice machine"),
                 item_id null, priority ('urgent'|'soon'|'whenever'),
                 status ('open'|'in_progress'|'on_hold'|'done'|'cancelled'),
                 hold_reason null ('parts'|'vendor'|'access'|'other'),
                 assignee_email null, reported_by, due_on null,
                 schedule_id null, scheduled_for null,
                 created_at, updated_at, started_at, done_at
                 unique (schedule_id, scheduled_for)   -- no double creation

wo_photos        id, work_order_id, event_id null, path, width, height,
                 taken_by, created_at

wo_events        id, work_order_id, kind ('comment'|'status'|'assign'|
                 'priority'|'edit'|'created'), actor, body, from_value,
                 to_value, created_at
                 -- one table for the comment thread AND the activity log,
                 -- shown interleaved on the detail screen

schedules        id, title, details, area_id, item_id null, priority,
                 assignee_email null, every_n int, unit ('day'|'week'|'month'),
                 weekday null, month_day null, lead_days int default 0,
                 next_due_on, active, created_by, created_at

watchers         work_order_id, email  -- reporter + assignee are implicit;
                 -- anyone can tap "Follow"

push_subscriptions  endpoint pk, email, p256dh, auth, user_agent, created_at
notify_prefs     email pk, push bool, email bool, digest bool
```

Statuses and their meaning:

- **Open**: reported, not started. Unassigned ones float to the top of the
  team's list.
- **In progress**: someone is on it (sets `started_at`; assigns to the actor if
  unassigned).
- **On hold**: waiting, with a required reason (parts on order, vendor coming,
  can't get access). Shown with the reason, so "why isn't this fixed?" answers
  itself.
- **Done**: fixed (sets `done_at`; a closing note is encouraged, and an "after"
  photo is optional).
- **Cancelled**: duplicate or not a problem. Admin/tech only, or the reporter
  on their own Open report.

Priority uses plain words: **Urgent** (safety, or members affected today),
**Soon** (this week), **Whenever**. Urgent is the only thing drawn in red.

Photos go to a **private** bucket `maintenance-photos`, path
`<work_order_id>/<uuid>.jpg`, read through short-lived signed URLs.

### Screens (phone first)

Bottom tab bar, four tabs, thumb-reachable: **Today · Work orders · Report ·
Items**. Admins get a fifth, **Schedules**. On a wide screen the tabs become a
left rail and lists become tables.

1. **Today**
   - For techs: *Mine*, *Unassigned*, *Due today / overdue* (scheduled jobs).
   - For reporters: *My reports* with their current status, and *Recently
     done* ("your cart charger was fixed").
   - Urgent items pinned on top in a red band.

2. **Work orders** list
   - Filter chips: Open · Mine · Unassigned · Urgent · On hold · Done.
     Area and department picker. Search by title, number, item tag ("cart 42").
   - Each row: thumbnail, title, area, age ("2 d"), assignee initials, status.
     Sorted urgent → oldest open.
   - Desktop: a sortable table with bulk assign and bulk status.

3. **Report** (the screen that decides whether anyone uses this)
   - Opens straight to a big **Take photo** button (`<input type=file
     accept=image/* capture=environment>`), with "Add without a photo" below.
   - Then one screen: **Where** (area chips, recent areas first; optional
     "which item" picker filtered by area; optional "exactly where" line),
     **What's wrong** (one line, required; details optional), **How urgent**
     (three big buttons, Soon preselected).
   - While picking an area, open work orders in that area show as *Already
     reported?* with a **Me too** button that adds a comment and a photo to the
     existing one instead of creating a duplicate.
   - **Send to maintenance**. Confirmation shows the number (#1042) and a link
     to follow it.
   - Photos are resized in the browser to about 1600 px JPEG (~300 KB) before
     upload, which also converts iPhone HEIC and stays well under the 3 MB
     server-action limit.

4. **Work order detail**
   - Photo strip (tap for full screen), title, area/spot, item link, priority,
     due date, reporter, age.
   - **One big status control** for the next likely step ("Start", "Put on
     hold", "Mark done"), with assignment ("Take it" / assign to…).
   - Thread: comments, photos and activity lines interleaved by time
     ("Ian moved this to On hold: waiting on parts · 9:14 am").
   - Comment box with photo attach. Follow / Unfollow.

5. **Items**
   - Grouped by area, with search by name or tag. The cart fleet is one
     category with tags.
   - Item page: details, warranty (with "warranty ends in 40 days" or "out of
     warranty"), vendor tap-to-call, **Report a problem with this** (prefills
     the form), and history (every work order, newest first; count of repairs
     in the last 12 months).
   - Admin: **Import CSV** with a column mapper and a preview of rows to be
     added or skipped.

6. **Schedules** (admin)
   - List: title, area/item, "every 2 weeks", next due, assignee, last done.
   - Form: what, where, item, repeat (every N days/weeks/months, optional
     weekday or day of month), create it N days early, assignee, priority.
   - Pause / resume. "Create now" for a one-off early run.

7. **Hub tile** on `/admin`: course photo like the other tiles, with
   "N open · N urgent · N overdue".

8. **First run / install**: on a phone not yet installed, a card explaining
   "Add to Home Screen" (with the iPhone Share → Add to Home Screen steps),
   then "Turn on alerts". Same pattern as `components/caddie/PushOptIn.tsx`.

### Alerts

| Event | Push to | Email to |
|---|---|---|
| New work order | techs + admins (Urgent: `requireInteraction`, vibrates) | admins, Urgent only |
| Assigned | the assignee | the assignee |
| Status change | reporter + watchers | reporter when Done |
| Comment | reporter, assignee, watchers (not the author) | none |
| Scheduled job created | its assignee (or all techs if none) | none |
| Morning summary, ~6:30 am Pacific | none | techs + admins: due today, overdue, urgent open, on hold over 7 days |

Push taps open the work order. Tags (`wo-<id>`) collapse repeat alerts about the
same job. Each person can turn push, email and the summary on or off on a
small settings page.

### Scheduled maintenance engine

- `lib/maintenance/schedule.ts` (pure, tested): `nextDue(schedule, fromDate)`
  for every N days, weeks (optionally on a weekday) or months (optionally on a
  day of the month, clamped to month end). `dueToCreate(schedules, today)`
  returns those with `next_due_on - lead_days <= today`.
- `/api/cron/maintenance` (Vercel cron, daily ~5:45 am Pacific, `CRON_SECRET`):
  for each due schedule, insert the work order with
  `(schedule_id, scheduled_for = next_due_on)` (the unique index makes a rerun
  harmless), then advance `next_due_on`. Missed days catch up by creating one
  work order for the latest missed date, not one per day. The same run sends
  the morning summary.
- **Next due counts from the due date, not from completion.** Filters every 3
  months stay on the calendar even if one was done late. (Open question: some
  jobs, like cart service by hours, may want "from completion".)

### Look and feel

Use the hub's own palette and serif; this is a sibling of the hub, not a new
brand. The work itself carries the design:

- **Photos are the hero.** Lists lead with the problem's thumbnail; the detail
  screen opens on the photo. A tech recognises the job before reading it.
- **Status colour is information, not decoration:** Open sand `#b8966a`, In
  progress olive `#4b5a33`, On hold a muted slate `#6b6a5c` with its reason,
  Done deep olive `#2f3a20` with a check. Red `#b3262c` appears only for
  Urgent.
- **Built for the barn:** 48 px minimum tap targets, high-contrast text on
  paper `#fffdf8` for sunlight, one-handed reach (actions at the bottom), works
  on a shared tablet.
- **Plain words throughout:** "Send to maintenance", "Take it", "Put on hold",
  "Mark done", "Me too". The button name matches its toast ("Marked done").
  Empty states point to the action ("Nothing open in the cart barn. Report a
  problem").
- Own stylesheet (`app/admin/fix-me/maintenance.css`) scoped under
  `.mx`, so nothing leaks into globals or other apps.

### PWA

- `public/maintenance.webmanifest`: name "Pasatiempo Maintenance", short name
  "Maintenance", `start_url` and `scope` `/admin/fix-me`, olive theme, its
  own icon (the club mark on an olive tile, so it's distinct from the red
  Pasatiempo and green Caddies icons).
- `public/maintenance-sw.js`: push and notification click only, no offline
  caching (same reasoning as `caddie-sw.js`).
- Shared push sender: lift the VAPID setup and send loop out of
  `lib/caddie/push.ts` into `lib/push/webpush.ts` with no caddie imports. The
  caddie app keeps calling its own wrappers, so its behaviour doesn't change.
  Same VAPID keys.

## Files (planned)

```
supabase/migration-maintenance.sql          schema, tables, indexes, bucket, access_check
lib/sections.ts                              + maintenance section (schema "maintenance")
lib/hub/apps.ts                              + maintenance: admin | tech | reporter
lib/hub/log.ts                               + "maintenance" ActivityApp
lib/push/webpush.ts                          shared VAPID + send (from caddie/push.ts)
lib/maintenance/types.ts, data.ts, actions.ts
lib/maintenance/rules.ts (+ .test.ts)        who may do what; status transitions
lib/maintenance/schedule.ts (+ .test.ts)     nextDue, dueToCreate
lib/maintenance/notify.ts (+ .test.ts)       recipients per event; push + mail
lib/maintenance/photos.ts                    signed upload/read URLs
lib/maintenance/csv.ts (+ .test.ts)          item import parse + validate
app/admin/fix-me/…                      layout, today, list, [id], report,
                                             items, items/[id], schedules, settings
app/api/cron/maintenance/route.ts            schedules + morning summary
components/maintenance/…                     PhotoCapture (resize), StatusControl,
                                             Thread, AreaPicker, MeToo, ItemPicker,
                                             InstallCard, PushOptIn
public/maintenance.webmanifest, maintenance-sw.js, icon
vercel.json                                  + cron
```

## Build stages

Each stage ends with something staff can use.

1. **Report and track.** Migration, roles, areas seeded, Report screen with
   photo resize and upload, list, detail with status, assignment, comments and
   activity. Hub tile. *Usable by Ian and the maintenance team on day one,
   with alerts by checking the app.*
2. **Alerts and install.** Shared push module, manifest and service worker,
   install and opt-in cards, push and email per the table, notification
   settings, "Me too" duplicate check.
3. **Equipment.** Items, item pages and history, warranty display, report from
   an item, CSV import (load the cart fleet and the kitchen equipment).
4. **Scheduled maintenance.** Schedules UI, `schedule.ts`, the cron, the
   morning summary.
5. **Desktop view.** Table layout, sorting, bulk assign/status, filters saved
   in the URL.

## Testing

- Vitest on the pure logic: status transitions and role permissions
  (`rules.ts`), `nextDue` across month ends, leap years, weekday and lead-days
  cases (`schedule.ts`), recipient lists that never include the actor and
  respect prefs (`notify.ts`), CSV parsing with bad rows (`csv.ts`).
- Server actions re-check role and ownership (`assertApp`) and are tested for
  a reporter trying to close or reassign someone else's work order.
- Cron route: running twice on the same day creates nothing new.
- On real phones: iPhone (installed and not), Android Chrome, a shop tablet.
  Photo from camera, HEIC, portrait/landscape, push arriving with the phone
  locked.

## Later (not v1)

- **QR stickers**: print sticker sheets per item/area (the app already ships
  `qrcode`); scanning opens the report form with the item prefilled. Start
  with staff (signed-in) scans; a no-login staff PIN or member/guest page after.
- Vendor directory linked to items and work orders.
- Costs, parts and time on a work order; spend per item.
- Spanish UI for cart and kitchen staff.
- SMS for Urgent, using the caddie texting setup.
- Reports for Ken: open time by area, repeat offenders, warranty claims caught.

## Open questions for Ian

1. Who is on the maintenance team (names and emails for the `tech` role), and
   who is the maintenance lead (`admin`)?
2. The area list: confirm or edit the seeded areas above.
3. Should Urgent reports also alert someone after hours, or only during the
   working day?
4. Recurring jobs: always counted from the due date, or some from the date
   they were last done (cart service by hours)?
5. Do reporters see all work orders (proposed, to catch duplicates) or only
   their own and their department's?
6. Icon: club mark on an olive tile OK, or another colour?
