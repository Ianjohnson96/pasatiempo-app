# Club Hub app check — December 2026

A full pass over the Pasatiempo app (Club Hub and the public sites): what is
set up, whether it works, the holes found, what was fixed, and what to do next.
Fixes are on branch `ccr-184652eb-6qoo6g`.

## What is set up

| Area | Where | Who |
| --- | --- | --- |
| Club Hub (sign-in, People & access, Activity) | `/login`, `/admin`, `/admin/people`, `/admin/activity` | Staff; super admin and app admins |
| Event Planner | `/admin/events`, public `/events/e/<slug>` | Event admins; public sign-up |
| Caddie Program | `/admin/caddie`, caddie portal `/caddie`, SMS webhook | Caddie staff; caddies (own cookie sessions) |
| Merchandise Program | `/merch` (+ Python report reader `api/merch/reports.py`) | Owner, staff, viewers |
| Shootouts | `/admin/shootout`, public `/shootout` | Shootout admins and staff |
| Fix Me | `/admin/fix-me` (installable app) | Admins, techs, reporters |
| Lesson Book | `/lessons` (own sign-in) | The owner only |
| Public sites | `/invitational`, `/mhi`, `/shootout`, `/sombrero` | Anyone; switchable per site |
| Scheduled runs | `/api/cron/{merch,lessons,maintenance}` (Vercel), `/api/cron/caddie` (pg_cron) | `CRON_SECRET` |

Health on the branch: TypeScript clean; **1,068 tests in 93 files pass**; the
production build succeeds; `npm run lint` has no errors; `npm audit` reports
**0 vulnerabilities**; the merch pipeline's 56 Python tests pass.

What was found sound: every server action re-checks the caller (the admin
gate is not the only line); sessions use `getUser()` (server-verified);
the service-role key never reaches the browser; every table has RLS with
grants to the service role only; the Twilio webhook verifies signatures and
de-duplicates; caddie and Lesson Book sessions are random, hashed, httpOnly;
emailed sign-in links need a button press; email templates escape all
wording; event manage links are HMAC-signed; CSV exports guard formulas;
Fix Me photos are private with signed links; Shootout emails stay private.

## Fixed in this pass

| Severity | What | Fix |
| --- | --- | --- |
| **Critical** | Next.js 16.2.9 had a critical advisory set, including a **proxy (middleware) bypass**; `proxy.ts` is the `/admin` gate. Also RCE/SSRF/cache-poisoning advisories. | Upgraded to 16.5.0; `npm audit` now 0. |
| Medium | Any signed-in staff member could call `resetPassword` and set the password of a person with no app access yet (`[].every()` is true), then sign in as them. | App admins / super admin only; a person with no apps is the super admin's. |
| Medium | Open redirect after sign-in: `/login?next=%2F%09%2Fevil.example` (browsers strip the tab). | `safeNext` refuses control characters and must resolve to this site (tested). |
| Medium | Caddie and Fix Me push sign-ups stored any URL; every alert then POSTed to it with the VAPID token (blind SSRF). | `isPushSubscription` allows the browser push services only (tested); old rows are skipped/pruned. |
| Medium | A caddie could have the club text any number repeatedly (and record consent for it) via `setMyTexts`. | Confirmation text once per sign-up; a new number at most every 5 minutes. |
| Medium | Public event sign-up ignored the event's **guest rules** (only self-edit checked them) and stored answers **raw** (unbounded, any shape). | `guestProblem` on sign-up; answers, names, phones and guests cleaned and bounded on every path (tested). |
| Medium | The sign-up form could be used to flood any inbox (each sign-up emails the address given). | 8 sign-ups per address per hour across all events. |
| Medium | Event photos went to a public bucket with the browser's claimed type: HTML/SVG "photos" would be served as pages. | Stored as what the bytes are (`sniffImage`, tested); logos too. |
| Low | No security headers at all. | nosniff, HSTS, `strict-origin-when-cross-origin` everywhere; no framing of admin, sign-in, Lesson Book, caddie, merch; `no-referrer` on manage links. Public sites can still be embedded. |
| Low | Cron secret compared with `===`; merch run returned raw error text. | `cronAuthorised` (constant time, fails closed, tested). |
| Low | Merch report reader: a zip-bomb `.xlsx` could take it down; it trusted a client-sent `prior`. | Refuses files that unpack past 150 MB / 200:1; always reads prior from the database. |
| Low | Shootout `saveFlight` updated teams by id without checking the Shootout. | Scoped to this Shootout. |
| Low | Fix Me / Lesson Book CSV didn't guard cells starting with tab/CR. | Guarded. |
| Bug | Fix Me: raising a report to Urgent didn't move it to the front of the queue (CLAUDE.md says it should). | Fixed. |
| Chore | `npm run lint` failed (2 errors). | Fixed. |

## To do by hand (needs Supabase / Vercel access)

1. **Run `supabase/migration-security-hardening.sql`** in the SQL editor:
   event-photos bucket allows images only (8 MB); per-caddie lock so a caddie
   can't land on two overlapping loops at once; functions not executable by
   the API roles; API roles lose `usage` on hub/merch/mhi/caddie (the app uses
   the service role for all four); missing foreign-key indexes. Then run the
   check query at the bottom (should return no rows).
2. **Commit the live schema that isn't in the repo.** The tables the Event
   Planner and the Lesson Book actually use (`events.events`,
   `events.registrations`, `public.lesson_*`, `lesson_is_owner()`, the
   `event-photos` bucket) have no `create` in `supabase/`. The Lesson Book's
   member payment data relies on RLS there. Dump it
   (`supabase db dump --schema public,events`) and commit it so it can be
   reviewed and rebuilt. Check `lesson_is_owner()` is `security definer` with
   a fixed `search_path`.
3. **Confirm in Vercel** that `NEXT_PUBLIC_SITE_URL=https://app.pasatiempo.com`
   is set for Production (sign-in and reset links fall back to the request's
   Host header without it), and that `CRON_SECRET`, `EVENTS_LINK_SECRET`,
   `TWILIO_AUTH_TOKEN` are set (each fails closed without it).
4. **Supabase Auth settings:** redirect allow-list has no `*.vercel.app`
   wildcard; rate limits on; consider CAPTCHA (Turnstile) on sign-in, which
   also covers the Lesson Book.

## Recommended next (not done yet)

**Security**
- **Event capacity race.** `register()` reads the roster then inserts, so two
  sign-ups at the same moment can both take the last place (and both pass the
  roster limit). Move the check-and-insert into one Postgres function holding
  `pg_advisory_xact_lock(hashtext(event_id))`. Only matters for events that
  fill fast (popular clinics, member-guest).
- **Lesson Book sign-in.** The 10-tries-per-15-minutes counter is global, so
  someone typing wrong passwords can lock the owner out; and the anon key lets
  an attacker try passwords against Supabase directly. Strong password + MFA
  or CAPTCHA on that login; key the counter by IP.
- **Merch page CSP.** The stored-XSS spots are fixed (second sweep); a
  nonce Content-Security-Policy would be the backstop. Needs the
  `onerror="this.remove()"` in `shell.html` moved into the script first.
- **Caddie texts:** best practice is double opt-in (caddie replies Y to the
  confirmation before texts start), which also settles consent.
- **Database migrations** that redefine `hub.access`/`hub.sites` check
  constraints are order-dependent (re-running an old one fails or drops
  values); `migration-mhi-schema.sql` deletes the teams before reloading.
  Consolidate into one canonical constraint and guard the MHI seed.

**Features / gaps**
- **Error monitoring.** Failures are `console.error` only. Add Sentry (or
  Vercel's log drains + alerts), especially for the cron runs and email sends,
  which are best-effort and silent when they fail.
- **Cron health.** Show the last successful run of each scheduled job on the
  hub home (the runs already log to `hub.activity`), so a stopped job is seen.
- **Fix Me:** an urgent alert when an existing report is raised to Urgent
  (today only new urgent reports alert); cap photos per job.
- **Event Planner:** optional email confirmation before a sign-up counts
  (stops sign-ups in someone else's name); expiry on manage links after the
  event.
- **Admin-host TODOs:** `admin.pasatiempo.com` and the El Sombrero domain in
  `lib/sections.ts` are placeholders; remove or set them.

## Second sweep (Dec 6)

Four checks run side by side: errors that fail silently, merch page
script injection, dates and time zones, and performance at a few seasons'
data. Then accessibility. Health afterwards: TypeScript clean, **1,074 tests
pass**, production build succeeds.

### Fixed

| Area | What was wrong | Fix |
| --- | --- | --- |
| Merch (security) | Text staff can type (order line ids, stock-count figures, vendor lead times, SKU category codes) went into the page as HTML, so a crafted value could run as code on the owner's screen. A stored document could also override its own id. | Escaped or read as numbers; odd line ids replaced; ids always come from the database. |
| Lesson Book | Supabase stops a select at **1,000 rows** without saying so. Past that the nightly sync couldn't see older lessons and would insert them again; ledger money totals would leave rows out. | `allRows()` pages through (`lib/supabase/all-rows.ts`, tested) for the sync, ledger, billing, payments and client totals. |
| Lesson Book | From 4 PM Pacific, tomorrow's lessons showed under **Needs payment** (UTC date). | Course days. |
| Fix Me | The job list was capped at 500 newest-first: past that, the **oldest open jobs vanished**. | Open work read in full; only closed work capped. Photo lookups in chunks. |
| Fix Me | "Fixed <date>" and the summary email's New / Finished windows used the UTC day (evening jobs in two summaries). | Club days. |
| Fix Me | Daily run, summary, alerts, photo saves and queue moves failed silently; a failed summary was still marked sent. | Errors checked, logged to Activity (`cron.daily_failed`), the run returns 500; summary marked sent only if it went. |
| Caddie | A text reply that failed to save still told the caddie it was done; a crash lost the text (Twilio wasn't asked to retry). Daily run stopped at the first failing step. | Honest replies; errors return 500 so Twilio retries; each daily step runs on its own and failures are reported. |
| Merch | Reminder run: "nobody to remind" and a failed "already sent" marker were silent. | Reported as failed runs. |
| Shootout | Clearing a result and recording it again re-sent "You won / You lost". | Sent once per match. |
| Hub | "Forgot password" could send unlimited reset emails to an address. | 3 an hour per address. |
| Email | Resend allows 2 sends a second; bursts failed. | Paced, with retries on 429. Caddie hand-back alerts one email per person. |
| Event Planner | The member waited for the confirmation and organiser emails before seeing "You're in". | Sent after the reply. |
| Event Planner | /admin/events ran one query per event ever made. | One paged read. |
| Event Planner | Dates rendered in the browser's language (hydration mismatch for UK-English browsers); CSV sign-up times in UTC. | en-US; Pacific. |
| Accessibility | Event form focus ring nearly invisible; party size, guest names and the manage page's fields had no programmatic labels; sand text in Fix Me was 3.5:1; caddie saved/failed notices weren't announced. | Visible ring; labels; `--sand-text` at 6:1; `role="status"` / `"alert"`. |
| Performance | The proxy (and its Supabase Auth call) ran on every video, audio and font request. | Skipped for those files. |
| Caddie | The Jobs page read half a year of loops in one capped select and sent every loop id in one URL; a caddie's open work loaded every assignment they ever accepted; the ledger could pass 1,000 rows. | Paged; crews 100 loops at a time; open work joins on the loop's date. |
| Invitational | A first visit downloaded about 26 MB on a desktop and 13 MB on a phone in its first seconds: full-size films everywhere, the hero film loading under the opening reel, 1800px photos in small slots, fonts from Google. | 960px film copies for phones, 1000px WebP photo copies via `srcset`, hero waits for the reel, `next/font`. Measured: about 15 MB and 8.5 MB, most of it the reel's own photographs and films. |

### Recommended next (from this sweep)

**Data that will outgrow its reads**
- **Dispatch board** sends every caddie's full record for every loop (about
  1 MB a load at 40 loops × 60 caddies); send ids and flags plus one roster.
- **Caddie sweep** (if turned back on): `givePriority` reloads the roster and
  60-day ledger once per loop; `caddieLedger(60)` can pass 1,000 rows.
- **Lesson sync** sends one UPDATE per calendar event even when nothing
  changed; skip unchanged rows before it nears the 60 s limit.

**Pages**
- **El Sombrero** still loads its serif through a CSS `@import` from Google
  (the Invitational now uses `next/font`).
- **Event photos** are served at full size and all load at once in grid mode:
  Supabase image transforms or `next/image`, plus `loading="lazy"`.
- **Auth on every request:** the proxy calls `getUser()` (a network round trip)
  and admin pages call it again. `getClaims()` verifies locally.
- **Merch page** inlines about 620 KB of script into uncached HTML on every
  load; serve it as a cacheable file (and add the CSP above).

**Dates**
- The event editor reads date-time boxes in the laptop's time zone: an
  organiser travelling saves the wrong time. Convert from/to Pacific as the
  Lesson Book does (`courseLocalIso`).
