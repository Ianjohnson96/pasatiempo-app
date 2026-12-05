# Fix Me, round 2: built for Patrick and his assistant

Date: 2026-12-04 · Owner: Ian Johnson · Overrides the matching parts of
`2026-12-04-fix-me-design.md`.

## What Ian said

- The maintenance team is Patrick Furtado and his assistant. **Assigning jobs
  isn't needed.**
- Reporters give only **urgency, where, what, and some when**.
- Reporters can **mark a job completed**; Patrick and his team **mark it done
  or update its status**: getting parts, delayed, and so on.

## Devil's advocate: what goes wrong, and what we do about it

| Worry | Answer in the design |
|---|---|
| With no assignment, both of them drive to the same job, or each thinks the other has it. | Whoever taps **Start** is shown as on it ("Patrick's on it"), filled in automatically. No picker, no "assign" screen. |
| Reporters text Patrick anyway because they can't tell if anyone saw the report. This is the main reason apps like this get abandoned. | The job shows **"Seen by Patrick · 9:42"** the first time someone on the team opens it. Reporters see it on the job and in their list. |
| "On hold" tells a reporter nothing. Is it forgotten? | **Waiting** has a reason (Getting parts, Waiting on a vendor, Delayed, Scheduled, Other), an optional detail, and an **expected by** date, all shown to the reporter. If that date passes, the job shows as overdue in the summary. |
| Everyone picks Urgent. | Plain-language hints on each level. Urgent is red and warns that it alerts the team day or night. The team can change the urgency after the fact. |
| "When" and urgency say the same thing. | Urgency is how bad it is. **When** is a deadline or a time window: *needed by* (Today, Tomorrow, This week, a date) and an optional *best time to get in*. With no date, the urgency's usual target applies (Settings). |
| A reporter closes a job that isn't really fixed. | Reporters can mark only **their own** report completed, with an optional note. It's logged in the job's history and the team is alerted. |
| The team marks something done but it still isn't fixed. | The reporter gets **"Still broken"** on a done job they reported. It reopens the job and alerts the team. |
| The form gets long again. | One screen: photo, what's wrong, where (area chips plus an optional spot), how urgent, when. Equipment and extra detail stay optional. Only "what's wrong" is required. |
| Admins opening a job make it look "seen" to the reporter. | Only the maintenance team (role **tech**) marks a job seen. The super admin browsing doesn't count. |

## Changes

- **Statuses (labels only; stored values unchanged):** New (`open`), Working on
  it (`in_progress`), Waiting (`on_hold`), Done, Cancelled.
- **No assignment UI** anywhere: report form, job page, recurring jobs, list
  filters ("Unassigned" removed), home page. `assignee_email` stays and is set
  by Start, shown as "on it".
- **Report form:** what (photo, a line, optional detail) / where / how urgent /
  when (needed by + best time). Reporters can now set the needed-by date.
- **Job page:** "Seen by…", "…'s on it", waiting reason + expected date, and
  the team's buttons: Start, Waiting…, Done (with "what was done"). Reporter's
  buttons on their own job: Mark completed, Still broken.
- **Home:** for the team, Urgent / New (not started) / Working on it / Waiting.
  For reporters, their reports with Seen / status.
- **Schema:** `supabase/migration-maintenance-2.sql` (additive): `seen_at`,
  `seen_by`, `timing_note`, `expected_on`. **Run it before deploying this
  code.**
