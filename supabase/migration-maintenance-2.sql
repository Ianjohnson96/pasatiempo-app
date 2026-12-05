-- Fix Me, round 2 (2026-12-04): built around Patrick and his assistant.
-- Additive only: safe to run on the live hub database before or after the
-- code that uses it is deployed (the old code ignores these columns).
--
--   seen_at / seen_by  when the maintenance team first opened the job, so the
--                      reporter can see "Seen by Patrick" without texting him.
--   timing_note        the reporter's "best time to get in" ("before 10, the
--                      dining room is full at lunch").
--   expected_on        while a job is waiting (parts, vendor, delayed,
--                      scheduled): when the team expects to get back to it.
--
-- Run in the Supabase SQL editor for project whzelknnxvooguvbajap.

alter table maintenance.work_orders
  add column if not exists seen_at     timestamptz,
  add column if not exists seen_by     text,
  add column if not exists timing_note text check (timing_note is null or length(timing_note) <= 200),
  add column if not exists expected_on date;

-- Jobs that were already started have obviously been seen.
update maintenance.work_orders
   set seen_at = coalesce(started_at, updated_at), seen_by = assignee_email
 where seen_at is null and status <> 'open';
