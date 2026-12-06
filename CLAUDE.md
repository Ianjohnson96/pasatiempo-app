# Pasatiempo app — notes for Claude

## Brand assets

The club's official logo — the palm, the sleeping figure in the red sombrero,
and the founding year **1929** beneath — lives in `public/brand/`:

- `pasatiempo-logo-1929.png` — the logo as supplied by the club (full colour,
  black outlines and black "1929", transparent background, 1150×2000). Use it on
  light backgrounds.
- `pasatiempo-logo-1929-reverse.png` — the same logo for dark backgrounds and
  photographs: the black outlines and "1929" turned cream (#f5f0e2); the palm,
  hat and figure keep their colours. Made from the original, not redrawn.

Logo colours (sampled from the artwork): palm green `#546434`, sand `#c49c6c`,
sombrero red `#b41c14`, outline black.

The wordmark "Pasatiempo" in the logo's own brush script, traced to vector from
`public/logo-full.png`, is `public/invitational/img/wordmark-pasatiempo.svg`
(filled cream, for dark backgrounds). It is not a standard font — use the SVG
rather than substituting a typeface.

Other logo files: `public/logo-full.png` (logo + wordmark, no year),
`public/logo-mark.png` (small, no wordmark), `public/logo-events*.png` (the
red Events tile).

The club's full brand guide has not been added to the repository yet; if it
turns up, put it in `public/brand/` and summarise its rules here.

## Event photographs (Men's Club Invitational)

Photographs from past Invitationals, supplied by the club, live in
`public/invitational/img/event/`: each as the full-size original
(`<name>.jpg`) and a light 1000px copy for grids (`<name>-1000.webp`). The
list the home page's "Scenes from the Invitational" gallery shows is
`GALLERY` in `components/invitational/content.ts` — add a photograph by adding
both files and a line there. Use these for any later page, card or intro.

## The Invitational intro

The opening title sequence on the Invitational page is
`components/invitational/IntroReel.tsx`. The one visitors get is
`DEFAULT_VARIANT`; every other cut still plays with `?intro=<name>`.

- **Default: `somewhere`** — cut to Keane's "Somewhere Only We Know" with its
  first chorus (`public/invitational/audio/intro-somewhere-lyrics.mp3`, 48 s):
  the opening piano, the first chorus, the song's ending. Twenty shots,
  photographs and three drone flyovers (`public/invitational/video/intro/`),
  timed to the words; all in colour, no year card, ending on the clock. The
  shots are named in `SHOT` (the names on the running-order board); the cut,
  its cues and the reasoning are in the comment above `SONG_LYRICS_CUES`.
- **Earlier defaults, kept:** `somewhere-37` (37 s, the song's last chorus
  only) and `score` (the twelve-photograph scored dissolve to "A Perfect Day",
  1929 photographs and year card). To revert, set `DEFAULT_VARIANT` to either.

The club holds the licence for the Keane recording (confirmed November 2026).

**Smaller copies (Dec 6).** Phones get 960px copies of the films
(`<name>-960.mp4`: the hero films in `public/invitational/video/`, the reel's
flyovers in `video/intro/`), picked by `<source media>` (`FilmSources` in
`Invitational.tsx`, `smallFilm` in `IntroReel.tsx`). Every photo in
`public/invitational/img/` has a `<name>-1000.webp` copy offered by `srcset`
(`responsive()` in `Invitational.tsx`). A new film or photo there needs its
copy too (ffmpeg `scale=960:-2 -crf 26 -an -movflags +faststart`; sharp
`resize 1000, webp quality 78`). The hero films wait while the opening reel
plays (`useFilmReel(count, hold)`). The serif is `next/font` in
`app/invitational/layout.tsx`, read by the CSS as `--disp`.

## Men's Club Shootouts (Summer and Winter)

Two-man member match play, single elimination in flights, flight winners
meeting for the title. Public bracket at `/shootout` (the current one) and
`/shootout/<slug>` (any published one, past Shootouts included); the shop
records results at `/admin/shootout` (hub app `shootout`, roles admin | staff).

- Data: schema `shootout` (`supabase/migration-shootout.sql`, which also loads
  the 2026–27 Winter draw). Only the draw and the results are stored; who plays
  whom, byes, the Championship and the champion are worked out by
  `lib/shootout/bracket.ts` (tested), so a corrected result never leaves a
  stale name further along. Results that stop fitting are swept on every save.
- Players' email addresses are on `shootout.teams` for the result updates; the
  public page gets teams through `publicTeams()`, which drops them.
- **Emails to the players (Dec 5):** Shootout → Emails
  (`/admin/shootout/<id>/emails`, `EmailsEditor.tsx`, admins). A first result
  (not a correction) sends "You won" (score, who and when next) and "You lost"
  to the two teams, and "Next match set" to the team already waiting;
  "Your match" goes to every team with a match to play when an admin presses
  Send. Each can be switched off; copies can go to the shop (up to five
  addresses); the other team's addresses are included only if "Include the
  other team's email addresses" is on (off by default). Admins edit each
  email's subject, heading, opening line, button and closing line with
  fill-ins, live preview and "Send me a test". Built by
  `lib/shootout/email.ts` (tested), sent from `recordResult` /
  `sendMatchEmails` in `actions.ts`, best effort (a failed email never fails
  a result). Stored on `shootout.shootouts.notify`: needs
  `supabase/migration-shootout-2.sql` (one additive column) run first; until
  then the defaults still send and only saving the Emails page is refused.

## Event Planner: organiser alerts

Each event can email its organisers when someone signs up, changes their
registration or cancels (all off by default): "Tell the organisers" in the
editor's Email section and the Emails card on the event's Manage page, beside
the confirmation email's wording. Stored on the event's `theme.notify`
(`OrganiserNotify` in `lib/events/theme.ts`, no migration); addresses blank =
the event's contact. Built by `lib/events/organiser-email.ts` (tested), sent by
`alertOrganisers` in `lib/events/actions.ts` (best effort; never fails the
member's sign-up). Staff changes on the roster don't send alerts.

## Fix Me (maintenance work orders)

Staff report what's broken (photo, description, area, equipment) and the
maintenance team tracks it to done. Hub app key `maintenance` (roles admin |
tech | reporter), screens at `/admin/fix-me`, installable as its own phone app
(`public/fix-me.webmanifest`, `public/fix-me-sw.js`, scope `/admin/fix-me/`).

- Data: schema `maintenance` (`supabase/migration-maintenance.sql`): areas,
  items (equipment), work_orders, events (comments and activity in one
  thread), photos (private bucket `maintenance-photos`, signed URLs),
  schedules (recurring jobs), settings, push subscriptions, alert prefs.
- Logic, all tested: `lib/maintenance/rules.ts` (who may do what, status flow,
  sorting), `schedule.ts` (repeat rules and the daily run's catch-up),
  `recipients.ts` (who hears about what), `csv.ts` (equipment import).
- Daily run: `/api/cron/maintenance` creates due recurring jobs and sends the
  summary email (frequency set in Fix Me → Settings).
- Spec and Ian's decisions: `docs/superpowers/specs/2026-12-04-fix-me-design.md`,
  then **round 2** (`docs/superpowers/specs/2026-12-04-fix-me-round-2.md`),
  which overrides it: the team is Patrick and his assistant, so **no
  assigning** (whoever taps Start is shown as on it); reporters give what /
  where / how urgent / when (needed by + best time) and can mark their own
  report completed or "still broken"; the team marks done or Waiting (getting
  parts, vendor, delayed, scheduled + expected date); the job shows "Seen by…"
  once a tech opens it. Statuses keep their stored values; labels are New /
  Working on it / Waiting / Done. Round 2 needs
  `supabase/migration-maintenance-2.sql` (additive columns) run first.
- **Round 3 (Ian, Dec 5), overrides round 2 where they differ:** only the two
  techs (Patrick and his assistant) work jobs: open (seen), start, waiting,
  done, hand a job to each other, order the queue. Everyone else reports,
  sees the whole board and edits their own report (urgency too) until it's
  done; reporters no longer mark completed or reopen. Admins (Ian, Steve) run
  the app, edit any job and hand jobs to a tech, but are never on one.
  **The queue** (`lib/maintenance/queue.ts`, tested): one shared line of jobs
  nobody has started, in the order the techs will take them; everyone sees
  "Next up" / "3rd in line"; urgent reports join at the front; a job leaves
  the line once started, waiting, done or cancelled. Needs
  `supabase/migration-maintenance-3.sql` (one additive column) run first.
- Emails: `lib/maintenance/email.ts` (tested) builds every alert and the
  summary; who gets what is `recipients.ts`. Each is a white sheet under the
  pine Fix Me bar: the job as a ticket with its number as a plaque, as in the app, the four-step track on the reporter's
  emails, the first photo (the report's, or the after photo on "It's fixed")
  as a 30-day signed link made only when an email goes out (`notify.ts`), and
  a line saying why the person got it. The summary opens with the counts at
  a glance; late and urgent lines are red.
- **Admins edit the emails' wording** in Fix Me → Settings → Emails
  (`/admin/fix-me/settings/emails`, `EmailEditor.tsx`): subject, heading,
  opening line, button and closing line of the urgent report, waiting, it's
  fixed, job handed to a tech and the summary, with fill-ins like
  `{reporter}`, a live preview (`email-samples.ts`, a made-up job) and "Send
  me a test". The layout stays fixed. The words and their defaults are
  `lib/maintenance/email-copy.ts` (tested); what admins change is stored in
  `maintenance.settings.data.emails` (only parts that differ from the
  default; no migration), saved by `saveEmailCopy`, read by `notify.ts` and
  the summary run.
- **The Planner (Ian, Dec 5): Patrick runs it.** Recurring jobs and planning
  are the "plan" permission in `rules.ts`: techs and admins (settings and
  areas stay admin-only, "schedules"). The Planner (`/admin/fix-me/calendar`)
  opens on "Coming up" (overdue, then the next two weeks day by day) with the
  month beside it on wide screens; its data is `lib/maintenance/planner.ts`
  (tested). A recurring job's next date can be made now or skipped
  (`skipOne` in `schedule.ts`, `skipNextDate` in `actions.ts`); a recurring
  job can go to one tech or "whoever's free"; "Plan a job" is the report form
  in plan mode (`/admin/fix-me/report?plan=1&due=YYYY-MM-DD`).
- On the job page, **Edit details** (`EditDetails` in `JobExtras.tsx`) lets a
  reporter fix their own open report and the team any open job; the thread
  says what changed. **Mark done** takes a note and up to three after photos
  (`markDone` in `actions.ts`), shown on the done update and mentioned in the
  "Fixed" email. The team's home has one-tap **Start** (next up) and **Done**
  (working on now, second tap confirms): `QuickStep` in `QueueBoard.tsx`.
- Desk screens get two columns: the job page (story left, facts panel right,
  `.fx-job`), both homes (`.fx-home-cols`; the team's shows "Planned this
  week" from the Planner). Jobs has an **Up next** filter (the queue in
  order); Jobs and Equipment share `SearchBox.tsx`; Equipment filters
  "Needs work" and "Warranty ending" (60 days).

- **The look: "Tee sign" (Ian, Dec 5).** White page, rows with hairlines
  instead of cards. A job's number is a plaque like a tee marker (`.fx-ticket-no`,
  `.fx-jobhead .no`), coloured by where it stands: red urgent, palm working,
  slate waiting, pine new, outlined when done. Section headings are ruled
  (title, count in a ring, pine rule). Both homes open with a pine day band
  (the date and a sentence of where things stand, each part a link) instead of
  number tiles. Buttons and chips are pills; anything chosen is pine (red
  only for Urgent). The Up next arrows show only after **Reorder**. The rules
  are the "Tee sign" block at the end of `fixme.css`, which overrides older
  rules for the same selectors.
- **Tee sign, round 2 (Ian, Dec 5: "make the change unmistakable"):** the app
  sits in a pine frame. The top bar, the tab bar (phone) and the rail (desk)
  are pine, with sand for the chosen tab's marker and the Report button; every
  page's back link, title and line (or the job's plaque and title) sit on a
  full-width pine band, done in CSS from the page's own `.fx-back`, `.fx-h1`,
  `.fx-sub`, `.fx-headrow` and `.fx-jobhead` (direct children of `.fx-page`),
  so a new page gets it by using those. Home's day band carries **the sign**
  (`.fx-sign` in `page.tsx`): for the team, the job you're on or else the one
  next up, big, with its Start or Done; for a reporter, their latest open
  report with its track. It hangs off the band onto the page, and that job
  isn't repeated in the list under it. The rules are the "Tee sign, round 2"
  block at the very end of `fixme.css`.
- **See Fix Me as (Ian, Dec 5):** an admin can switch to seeing and using
  Fix Me as a tech or a reporter (Settings → See Fix Me as), to check it works
  for them. The choice is the `fx-view` cookie (8 hours), read through
  `viewRole` in `rules.ts` (tested: only a real admin's choice counts, and it
  only steps down) by both `pageCtx` and the actions' `me()`, so screens and
  permissions agree; what they do is real and recorded under their name. A
  sand bar at the top of every screen (`ViewBanner` in `TabBar.tsx`) says so
  and goes back. New jobs have **no due date** unless the reporter picks one
  (the per-urgency targets in Settings are blank by default).
- **Settings is in the top bar** on every screen ("Settings" for admins, "My
  alerts" for everyone else), not only behind the Planner's bell.
  `warrantyBadge` and `daysTo` live in `components/fix-me/bits.tsx`: the
  equipment item page is a server component and can't call a function from a
  "use client" file (that crashed every equipment page).
- **Round 4 (Ian, Dec 5): vendors, Reports, the checklist.** Needs
  `supabase/migration-maintenance-4.sql` (additive: `maintenance.vendors`,
  `vendor_id` on items and work_orders, and copies the typed-in vendors on
  equipment into the directory) run first.
  - **Vendors** (`/admin/fix-me/vendors`, beside Equipment under the same tab
    via `EquipmentNav` in `bits.tsx`): the directory, each vendor's page (tap
    to call, what they look after, their jobs), kept by techs and admins
    ("items" permission), read by everyone. Equipment picks its vendor from
    the directory or adds one from the form (`vendorFromForm`); the old
    vendor text fields on items are cleared on save. On a job, the team picks
    the vendor called out (`setJobVendor`, said in the thread); everyone sees
    it, or who services the equipment, with a call link.
  - **Reports** (`/admin/fix-me/reports`, techs and admins, "plan"): a
    golf-scorecard strip (reported, fixed, open, typical fix and start times
    as medians, on time), reported vs fixed per day/week/month
    (`ReportChart.tsx`, colours checked with the dataviz validator), and
    tables by area, equipment, vendor, urgency and tech, plus waiting longest;
    "Download the jobs" is `reports/csv`. Numbers are `lib/maintenance/
    reports.ts` (tested). On the desk rail and the Planner's buttons.
  - **Start from a checklist** (`/admin/fix-me/recurring/checklist`): common
    clubhouse, kitchen, cart and shop upkeep by how often it comes round
    (`lib/maintenance/checklist.ts`, tested); ticked tasks become recurring
    jobs in one go (`addChecklist`), spread across the week, with the area
    guessed from its words; titles already recurring are skipped.
- **A home for each role, and "Refined Tee sign" (Ian, Dec 5: "the app
  looks super similar for all types of people").** `app/admin/fix-me/page.tsx`
  renders one of three homes by the role seen (`ctx.role`, so "See Fix Me
  as" shows the others):
  - **Tech:** the sign ("You're on" / "Next up") with Start or Done, then the
    queue (`QueueBoard`), then recurring jobs coming up this week, waiting,
    the other tech's work and recently fixed.
  - **Admin:** the counts on a scorecard hung off the band (open, urgent,
    late, waiting, fixed this week, each a link), **Needs a look** (urgent not
    started, late, waiting past its expected date, unopened after a day, no
    update in a week; each job once, with the reason), **Keeps breaking**
    (equipment with 3+ reports in 30 days), **The team now** (each tech's job
    or "Free"), this week's numbers linking to Reports, and Up next. Logic in
    `lib/maintenance/overview.ts` (tested). No Start/Done: admins don't work
    jobs.
  - **Reporter:** the whole board in four lanes (In line, Being worked on,
    Waiting, Recently fixed; `.fx-lanes`), their own marked "Your report",
    "Everything / Only mine" (`?mine=1`, `.fx-show`), their latest report on
    the sign with its track.
  - Tabs follow the role (`TabBar team`): reporters get Home, Jobs, Report,
    Equipment; techs and admins add the Planner, and Reports on the desk rail.
  - The look: pages' headings are back on the white sheet (pine title, muted
    line, a hairline under it); the pine stays on the top bar, the rail and
    the home band. Section headings 19px. Rules: the "Refined Tee sign" block
    at the end of `fixme.css`, which overrides "Tee sign, round 2". Class
    names `.fx-seg` and `.fx-board` were already taken (form segmented
    control, old board strip): don't reuse them.

## Email

`lib/mail.ts` sends through **Resend's API** when `RESEND_API_KEY` is set
(Vercel → Integrations → Resend sets it; from defaults to
`Pasatiempo <noreply@app.pasatiempo.com>`, override with `MAIL_FROM`; the verified
Resend domain is `app.pasatiempo.com`, so senders must be @app.pasatiempo.com;
DNS is on AWS Route 53). Otherwise it falls back
to SMTP (`SMTP_*`). The app lives at `https://app.pasatiempo.com`
(`NEXT_PUBLIC_SITE_URL`). Supabase's own auth emails (invite, reset) use the
SMTP settings in the Supabase dashboard: see `supabase/auth-email-setup.md`.

## People & access: sign-ins

`/admin/people` can send someone a sign-in instead of setting a password:
**Copy sign-in link** (`signInLink` in `lib/hub/actions.ts`: Supabase
`generateLink`, invite for new people, recovery for existing logins, landing on
`/auth/confirm?token_hash=…`) and **Email invite** (`emailInvite`:
`inviteUserByEmail`, needs Supabase custom SMTP and the Invite template from
`supabase/auth-email-setup.md`). Adding a person defaults to a sign-in link.
App admins and the super admin only, for people whose apps they run; logged
to hub.activity (`login.link`, `login.email`).

## Club Hub sign-in (Dec 5)

`/login`, `/forgot` and `/account/password` share one cream title page,
`components/hub/SignInShell.tsx` (styles in `app/signin.css`, scoped to
`.signin`): the 1929 logo, an eyebrow, a serif title (`/login` is
"Club Hub"), a paper card with the form, and the footer line. It is the
Lesson Book cover's palette on purpose; the Lesson Book keeps its own cover
and "own password" note so the two sign-ins aren't confused. Supabase errors
never reach the screen raw: `lib/hub/auth-messages.ts` (tested) turns them
into plain English. Design: `docs/superpowers/specs/2026-12-05-club-hub-sign-in-design.md`.

## Emailed sign-in links need a button press (Dec 5)

Microsoft 365's Safe Links opens every link in club email before the person
does. A one-time link that signed in on opening was spent by the scanner (seen
on the Lesson Book's password link: verified 14 s after sending, then Ian's
click got "One-time token not found"). So `/auth/confirm` (Club Hub reset,
invite and sign-in links) and `/lessons/auth/confirm` (Lesson Book password
link) are pages with a Continue / "Set my password" button; only the button's
server action (`confirmSignInLink` in `lib/hub/confirm-actions.ts`,
`confirmLessonLink` in `lib/lessons/session-actions.ts`) uses the token.
Parameter checks and where each link goes: `lib/hub/confirm-link.ts` (tested).
Never make a one-time link act on GET.

## App check (Dec 6) and security rules

The full check is `docs/app-check-2026-12.md` (what's set up, what was fixed,
what's left). Run `supabase/migration-security-hardening.sql` if it hasn't been.
Rules it set, to keep:
- Every `"use server"` export is a public endpoint: re-check the caller in it.
- Redirect targets go through `safeNext`; cron routes through `cronAuthorised`;
  push subscriptions through `isPushSubscription` (`lib/push-endpoint.ts`);
  uploads to a public bucket are stored as what `sniffImage` says they are.
- Public sign-up input is cleaned by `lib/events/signup-input.ts` and
  `coerceAnswers` (bounded) on every path, including edits.
- Security headers are in `next.config.ts`; a new private area joins
  `PRIVATE_PATHS` there so it can't be framed.
