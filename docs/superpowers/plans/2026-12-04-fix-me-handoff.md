# Fix Me — handoff (2026-12-04, 2:20 pm)

Branch: `maintenance-app` (not merged). Spec and Ian's decisions:
`docs/superpowers/specs/2026-12-04-fix-me-design.md`. Overview in CLAUDE.md
under "Fix Me".

## Done

- App built: hub tile, Home, Jobs, Report, job page, Equipment (+ CSV import),
  Planner calendar, Recurring jobs (repeat builder), Settings, push + email
  alerts, daily cron (`/api/cron/maintenance`, in vercel.json).
- Checks: `tsc` clean, `vitest` 857 passing (47 Fix Me), eslint adds no new
  problems (2 existing errors are in events/CopyLink and mhi/EventSite).
  A local `next build` only fails on Google Fonts for other apps (no network
  in that sandbox); Fix Me uses no web fonts.
- **Migration has been run on the live hub database** (project
  `whzelknnxvooguvbajap`, migration `fix_me_maintenance`): schema
  `maintenance`, 16 areas seeded, private bucket `maintenance-photos`, and the
  `hub.access` `access_check` constraint now allows
  maintenance admin | reporter | tech.
- **Patrick Furtado** (`pfurtado@pasatiempo.com`) added to `hub.people` with
  Fix Me role **tech** (he receives and fixes jobs). He has **no sign-in yet**
  (no auth user).
- Ian (`ijohnson@pasatiempo.com`) is super admin, so he's admin in Fix Me.
- Fix Me roles ordered admin, reporter, tech so People & access starts a new
  person on **reporter**.

## Still to do

1. **Expose the schema:** Supabase dashboard → Project Settings → API →
   Exposed schemas → add `maintenance`. Until then Fix Me pages show
   "Couldn't reach the Fix Me database".
2. **Deploy:** merge `maintenance-app` into `main` (Vercel builds it). Check
   the Vercel build passes and that `CRON_SECRET`, the VAPID keys and SMTP
   vars are set in production (the caddie and merch apps already use them).
3. **Patrick's sign-in:** after deploy, Ian sets his password in
   /admin/people (Set password), or Patrick uses "forgot password".
4. **Reporters:** Ian adds them in /admin/people; Fix Me starts on reporter.
5. Smoke test on a phone: install to home screen, turn on alerts, report a
   job with a photo, have Patrick take it and mark it done.

## Open questions for Ian

- Cart fleet / kitchen equipment spreadsheet to import?
- First recurring jobs to set up (e.g. septic every 2 weeks, ice machine
  filter every 6 months, battery water weekly on Mondays)?
- Spanish option on the Report screen for cart staff?
- Later: QR stickers, vendor directory.
