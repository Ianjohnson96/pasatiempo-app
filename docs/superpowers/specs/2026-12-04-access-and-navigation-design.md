# Access and navigation — design

Date: 2026-12-04 · Status: draft for Ian's approval (builder check done)

**Order of work** (each part ships on its own): D Caddie off → C shared
top bar → A hub gate → B event links → E Lesson Book login. The smallest
and safest go first. E goes last because it needs Ian (approving the account,
setting his password).

## Intent

More people are starting to use the Pasatiempo app: mostly public visitors,
some staff with logins, and members who sign up for events (the shootout is an
Event Planner event). Nobody should reach a part of the app they have no
permission for. Only people with a staff login reach the Club Hub. Staff should
always have one clear way back to the hub.

An access review (2026-12-04) found that the staff side holds: every staff
server action re-checks the role, every database table has RLS turned on, and
the caddie, merch, cron and SMS routes check their own credentials. The gaps
were these:

1. Supabase allowed public sign-ups. A stranger could make a login and reach
   the hub shell. Ian switched it off on the `pasatiempo-scheduler` project.
   **This app's project, `pasatiempo-events`, still reports
   `disable_signup: false`**, and needs the same switch.
2. Event self-service trusts a typed email. Anyone who knows a member's email
   can see that member's entry (phone, guests, partner's details), and can
   change or cancel it.
3. The way back to the hub is inconsistent from app to app.

Ian also asked for the Caddie Program to be hidden (it is tabled), and for the
Lesson Book to sit behind its own cover page with a login separate from the hub.

## Goals

- A. Only active people on the People list reach the Club Hub, not anyone who
  merely holds a Supabase login.
- B. Members prove an event entry is theirs with an emailed link, not a typed
  email.
- C. Every staff app has the same "← Club Hub" link in the same place. Public
  pages never show it.
- D. The Caddie Program is switched off, but kept so it can come back.
- E. The Lesson Book has its own login on a cover page at `/lessons`. A hub
  login never opens it, and a lesson login never opens the hub.

## Non-goals

- No confirm-by-email step for invite-only sign-ups. Entries still count
  straight away; staff remove any fake entry. (Ian's choice.)
- No member accounts or member logins.
- No custom domains in this change. (See "Later".)
- No two-step sign-in in this change. (See "Later".)

## Anti-goals (a failure even if it works)

- A member who registered before this change cannot get back into their entry.
- Hiding the caddie program stops caddies from texting STOP to unsubscribe.
  Carriers require that STOP works.
- The Lesson Book's data becomes readable by anything other than its owner
  account. Its privacy is enforced by RLS (`lesson_is_owner()`); that must stay
  the final word.
- "Find my entry" can be used to learn whether someone is entered, to flood a
  member's inbox, or to burn through the Resend free-plan limit (100 emails a
  day).

## Approaches considered (Ian picked the first in each)

**Event entries.** (1) *Emailed link* (picked): the confirmation email carries a
private "Manage your entry" link, and "Find my entry" emails the link rather
than opening the entry on screen. (2) *Entry code*: email plus a short code;
no extra email, but codes get lost. (3) *Shop only*: remove self-service
entirely. Safe, but it moves the work onto staff.

**Lesson Book login.** (1) *Its own account* (picked): a second Supabase Auth
user with its own session cookie, and RLS ownership moved to it. (2) *Second
password*: the hub login plus a lesson password and a lock cookie. Quicker, but
not a separate login, and it takes two steps every time.

**Caddie.** (1) *Switched off* (picked): no hub tile, the pages show "not
available" (the super admin can still look), and the nightly job stops.
(2) *Tile hidden only*: the pages and the job would keep running.

## Design

### A. Hub gate by People list

- Today `proxy.ts` treats any Supabase user as staff for `/` and `/admin/*`.
  Instead, `/admin/*` and `/` require an active `hub.people` row for the
  signed-in email. Check it in `app/admin/layout.tsx` with `getPerson()`
  (already one cached read per request). A layout can't clear cookies, and the
  proxy bounces signed-in users away from `/login`, so a person with a login
  but no active People row is redirected to a new route handler,
  `/auth/not-staff`, which signs them out (route handlers can write cookies)
  and then redirects to `/login?notice=not-staff`. The login page shows "This
  login isn't set up for the Club Hub." *(Our call, after the builder check.)*
- `/account/password` gets the same check.

### B. Event entries: emailed manage link

- **Token.** An HMAC-SHA256 over `registration id` with a new server secret
  `EVENTS_LINK_SECRET`. Link: `/events/e/<slug>/manage?t=<token>`. It doesn't
  expire on a timer. Self-service locks after the deadline, as it does today.
  Builder's call: HMAC needs no per-link storage; per-link revocation isn't
  needed at these stakes.
- **The confirmation email** (`sendConfirmations` / `sendTeamConfirmation` in
  `lib/events/actions.ts`) gains a "Manage your entry" link.
- **Tournament teams: the entering member only** (Ian's choice). Only the
  member's copy of the team confirmation carries the link (`teamEmails()` in
  `lib/events/tournament-email.ts` sends to every player, so the member's copy
  must be built separately). Only the member's email finds the entry in "Find
  my entry". Guests ask the member or the shop for changes.
- **"Find my entry"** (`ManageRegistration.tsx`): the visitor types an email,
  and the server emails one message listing a manage link for each of that
  email's live entries in this event. The screen always says "If that email has
  an entry, we've sent a link to it". No entry details appear on screen.
  Cooldown: at most one lookup email per email address per event every 10
  minutes, plus a site-wide cap of 60 lookup emails a day, which keeps
  confirmation emails inside Resend's 100 a day. Once the cap is hit, the
  screen says "We can't send links right now. Please email the golf shop."
  rather than dropping the request silently, so a real member isn't left
  waiting. Both limits are tracked in a small `events.link_requests` table
  (email, event, sent_at). *(Our call, after the builder check.)*
- **The manage page** verifies the token, loads that one registration and its
  own event, and shows the existing edit / cancel / drop-a-date controls.
- **Server actions.** `updateMyRegistration`, `cancelMyRegistration` and
  `dropMySlot` take the token instead of `(slug, email, regId)`. The
  registration id comes from the verified token, and the deadline lock uses the
  registration's **own** event. That fixes the current bug where the lock is
  computed from a caller-supplied slug. `lookupMyRegistrations` is replaced by
  the emailing lookup and no longer returns entry data.
- **Existing entries** (confirmation emails sent without a link) use "Find my
  entry" to get one. That satisfies the anti-goal.

### C. One shared staff top bar

- A new `components/hub/StaffBar.tsx`: the logo mark, app name, "← Club Hub"
  (to `/admin`), the signed-in email, and Sign out. Used by the Event Planner
  admin pages (replacing the `admin` branch of `components/events/AppBar.tsx`),
  People, Activity, and the Merchandise standalone shell (the existing
  `#backHub` link is made always visible to signed-in staff and restyled to
  match).
- The Club Hub page itself shows no "← Club Hub" link.
- Public pages (`/events`, `/mhi`, `/sombrero`, `/invitational`) never render
  it.
- The Lesson Book does **not** use it. Its bar links to its own cover page and
  signs out of the lesson account only (see E).
- Merchandise keeps today's rule. The link shows wherever merch is served at
  `/merch` (the hub lives on the same address), and stays hidden on a merch-only
  domain, where `/admin` isn't the hub. No merch domain exists today.
  *(Our call, after the builder check.)*

### D. Caddie Program switched off

- A new row `caddie` in `hub.sites`, inserted explicitly with
  `enabled = false`. `siteIsOn()` fails open (a missing row or a read error
  means "on"), so the caddie check uses a new `caddieIsOn()` that **fails
  closed**: only an explicit `enabled = true` row turns it on. The proxy skips
  site switches on `/admin` paths, so `/admin/caddie` gets its own explicit
  check.
- When it is off:
  - the proxy rewrites `/admin/caddie/*` and `/caddie/*` (including
    `/caddie/join/*`) to `/unavailable`, except for the super admin, who can
    still look (the same rule public sites already use);
  - **`/caddie/texts` stays public.** It is the texting terms page, which the
    carriers' reviewers must be able to read, so it falls under the same
    compliance anti-goal as STOP;
  - the hub has no Caddie tile, and no `caddieStats()` call;
  - `/api/cron/caddie` returns early with "switched off". It is called nightly
    by Vercel **and every 10 minutes by pg_cron**
    (`migration-caddie-pg-cron.sql`); the early return covers both;
  - **`/api/caddie/sms` is untouched**, so STOP and HELP replies still work.
- The super admin sees a "Caddie Program" switch alongside the public-site
  switches, to turn it back on.

### E. Lesson Book: its own login

- **Same email, different password** (Ian's choice). Ian signs in to the
  Lesson Book with the **same email** as the hub, but a **different
  password**. Supabase allows each email only once per project, so the Lesson
  Book account is a second Supabase Auth user under an internal alias address,
  `<hub-local-part>+lessons@<hub-domain>`. Ian never types the alias. The
  cover page takes his normal email, and the sign-in action maps it to the
  alias before calling Supabase (only the owner's email is mapped; any other
  email simply fails to sign in). The alias is a plus-address of his own inbox,
  so any mail Supabase might ever send to it still reaches him.
- The account is created with the admin API (works with sign-ups off), with
  `email_confirm: true` and **no password**. Ian sets his own password through
  the reset flow below; Claude never sees or types it. Creating the account is
  confirmed with Ian before it happens.
- **Approach considered and set aside:** keeping the hub login and adding a
  second Lesson Book password on top. It would also mean "same email,
  different password", but it requires the hub login first, and the book would
  no longer be a separate login. `public.lesson_owners.user_id` is moved
  to this user. RLS stays exactly as it is, so the database still has the final
  say.
- **A separate session.** `lessonBookClient()` in the existing
  `lib/lessons/db.ts` (today it wraps the hub `createClient()`) changes in
  place to a second Supabase SSR client with its own cookie name (e.g. `sb-lessons-auth`, via the `cookieOptions.name`
  / storage key) so it never collides with the hub session. The proxy also
  refreshes this session on `/lessons/*` requests (server components can't
  write refreshed cookies).
- **The cover page.** `/lessons` shows the cover and a sign-in form when there
  is no lesson session, and the dashboard when there is.
  `requireLessonBook()` / `assertLessonBook()` check the lesson session and the
  `lesson_owners` row, not `requireApp("lessons")`. Sign out
  (`/lessons/signout`) clears only the lesson cookie.
- **Forgot password / first password.** The hub's reset email template
  hard-codes `/auth/confirm?…&next=/account/password`, so the Lesson Book
  doesn't use Supabase's reset email. Instead, "Forgot password" on the cover
  calls `auth.admin.generateLink({ type: "recovery" })` for the alias, and
  emails that link through Resend to Ian's **real** email. The link goes to a
  new `/lessons/auth/confirm`, which verifies the token on the **lesson**
  cookie and lands on a lesson set-password page. Only the owner's email gets
  a link; the screen answers the same for any email. No Supabase dashboard
  change is needed, and the hub's reset flow is untouched. Ian's first
  password is set the same way. *(Our call.)*
- **The hub.** The Lesson Book tile stays visible to the super admin only, but
  shows no figures: the hub session can no longer read lesson data, by design.
  Remove `lessonStats()` from `app/admin/page.tsx`. The tile opens `/lessons`.
  Remove `lessons` from `APPS`, so it no longer appears on People & access.
- **Unchanged.** The calendar sync cron (`lib/lessons/sync.ts`) uses the
  service-role key and is unaffected. `/lessons/export` switches to
  `assertLessonBook()` (new meaning).
- **On shared shop computers,** an open hub session no longer exposes the book.

## Left to the builder

The HMAC vs stored-token detail (within the rule above), the cooldown storage
shape, the exact cookie name, and the StaffBar styling, matched to the hub's
existing look.

## Later (not in this change)

- Two-step sign-in for the super admin account.
- Drop `public.lesson_dedup_backup_20261024` once Ian confirms it isn't needed.
- A shared sign-in across `*.pasatiempo.com` before any app moves to its own
  domain.
