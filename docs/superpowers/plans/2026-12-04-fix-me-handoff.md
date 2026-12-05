# Fix Me — handoff (updated 2026-12-04, evening)

Spec: `docs/superpowers/specs/2026-12-04-fix-me-design.md`, overridden where
they differ by **round 2**: `docs/superpowers/specs/2026-12-04-fix-me-round-2.md`.
Overview in CLAUDE.md under "Fix Me" and "People & access: sign-ins".

## Where things stand

- **v1 is live:** PR #82 merged to `main`, deployed on Vercel.
- **Migration 1 has been run** on the hub database (`whzelknnxvooguvbajap`):
  schema `maintenance`, areas, private bucket `maintenance-photos`,
  `hub.access` allows maintenance admin | reporter | tech.
- **`maintenance` is an exposed schema** (Ian did it; checked: the Data API
  lists it among the exposed schemas).
- **Patrick Furtado** (`pfurtado@pasatiempo.com`) is Fix Me **tech** and has a
  sign-in.
- Branch `claude/happy-dijkstra-gmsst9` (not merged yet) adds:
  1. **People & access sign-ins:** "Copy sign-in link" and "Email invite" on
     every person. Adding someone now defaults to a sign-in link, and a
     password is optional. App admins and the super admin only; logged on
     Activity.
  2. **Fix Me round 2** (Ian's feedback): no assigning; reporters give what /
     where / how urgent / when; "Seen by Patrick"; the team marks Working on
     it / Waiting (getting parts, vendor, delayed, scheduled + expected
     date) / Done; reporters can mark their own report completed or "still
     broken". New home page sections: Urgent / New / Working on it / Waiting.
- Checks on the branch: `tsc` clean; `vitest` 867 passing; eslint shows no new
  problems (the 2 existing errors are in events/CopyLink and mhi/EventSite).
  Not clicked through in a browser: the sandbox has no Supabase credentials.

## To do, in order

1. **SMTP in Vercel** (Ian, Vercel → pasatiempo-app → Settings → Environment
   Variables, Production): the SMTP variables `lib/mail.ts` reads. Use the
   same values as the caddie and merch emails if they're set up; otherwise
   the M365 mailbox `noreply@pasatiempo.com` with SMTP AUTH on. Redeploy after
   saving. This sends Fix Me alerts and the weekly summary.
2. **Supabase custom SMTP** (only for "Email invite" and the forgot-password
   email): `supabase/auth-email-setup.md` steps 1–4, including the new Invite
   template (step 4). "Copy sign-in link" works without it.
3. **Run `supabase/migration-maintenance-2.sql`** (additive: `seen_at`,
   `seen_by`, `timing_note`, `expected_on`) **before merging round 2.** Old
   code ignores the columns, so running it early is safe.
4. Review and merge the branch; check the Vercel build.
5. Send Patrick's assistant a sign-in: People & access → Add → Fix Me: Tech →
   "Make a sign-in link to send them".
6. Phone smoke test: install to home screen, turn on alerts, report a job with
   a photo and a "when", check that "Not seen" turns to "Seen" when Patrick
   opens it, mark it Waiting (getting parts, expected date), then Done; as the
   reporter, try "Still broken".

## Open questions for Ian

- Is the summary email's "Waiting too long" threshold (7 days, or past the
  expected date) right?
- Should admins (not just techs) count as "seen", if the maintenance lead is
  ever made an admin?
- Cart fleet / kitchen equipment spreadsheet to import?
- First recurring jobs (septic every 2 weeks, ice machine filter every 6
  months, battery water weekly on Mondays)?
- Spanish option on the Report screen for cart staff?
- Later: QR stickers, vendor directory.
