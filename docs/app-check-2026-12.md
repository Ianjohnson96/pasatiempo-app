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
- **"Forgot password" throttle.** Public action; each call for a real address
  sends a reset email and logs a row. Add a per-address and per-IP limit.
- **Merch page.** No Content-Security-Policy, and ~80 `innerHTML` sites rely on
  `esc()`. A focused pass on those (staff-writable documents reaching the
  owner) and a CSP would close stored-XSS risk.
- **Caddie texts:** best practice is double opt-in (caddie replies Y to the
  confirmation before texts start), which also settles consent.
- **Shootout:** clear-then-record re-sends "You won/You lost". Remember a match
  has been emailed, or make clearing an emailed result admin-only.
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
