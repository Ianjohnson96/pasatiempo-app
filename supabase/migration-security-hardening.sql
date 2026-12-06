-- Security and integrity hardening from the December 2026 app check.
-- Additive and safe to run more than once. Run in the Supabase SQL editor.
-- Nothing in the app depends on it, so it can go in at any time.

-- ---------------------------------------------------------------------------
-- 1. Event photos: only real images, 8 MB at most.
--    The bucket is public; the app now checks the bytes itself (sniffImage),
--    and this makes Storage refuse anything else too.
-- ---------------------------------------------------------------------------
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
       file_size_limit    = 8388608
 where id = 'event-photos';

-- ---------------------------------------------------------------------------
-- 2. Caddies: one caddie can't be put on two overlapping loops at once.
--    guard_assignment() checks overlaps but only locks the loop's row, so two
--    different loops accepted for the same caddie at the same moment could
--    both pass. This trigger runs first (triggers fire in name order) and
--    holds a per-caddie lock until the transaction ends.
-- ---------------------------------------------------------------------------
create or replace function caddie.lock_caddie_for_assignment()
returns trigger
language plpgsql
set search_path = caddie, pg_temp
as $$
begin
  if new.caddie_id is not null then
    perform pg_advisory_xact_lock(hashtext('caddie.assignment:' || new.caddie_id::text));
  end if;
  return new;
end;
$$;

drop trigger if exists assignments_a_lock on caddie.assignments;
create trigger assignments_a_lock before insert or update on caddie.assignments
  for each row execute function caddie.lock_caddie_for_assignment();

-- ---------------------------------------------------------------------------
-- 3. Functions are not callable by the public API roles.
--    Postgres grants EXECUTE to PUBLIC by default; revoking from anon and
--    authenticated alone leaves that in place. The app calls these with the
--    service role only.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema caddie from public, anon, authenticated;
alter default privileges in schema caddie revoke execute on functions from public;
grant execute on all functions in schema caddie to service_role;

revoke execute on all functions in schema merch from public, anon, authenticated;
alter default privileges in schema merch revoke execute on functions from public;
grant execute on all functions in schema merch to service_role;

-- ---------------------------------------------------------------------------
-- 4. Schemas only the server uses: the API roles don't need to see them.
--    (Every table already denies them; this removes the last foothold.)
--    The app reads all four with the service role only (checked Dec 2026).
-- ---------------------------------------------------------------------------
revoke usage on schema hub    from anon, authenticated;
revoke usage on schema merch  from anon, authenticated;
revoke usage on schema mhi    from anon, authenticated;
revoke usage on schema caddie from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Indexes on foreign keys that had none (deletes and joins stay fast).
-- ---------------------------------------------------------------------------
create index if not exists notification_assignment_idx on caddie.notification_logs (assignment_id);
create index if not exists notification_loop_idx       on caddie.notification_logs (loop_id);
create index if not exists inbound_assignment_idx      on caddie.inbound_messages (matched_assignment_id);
create index if not exists inbound_caddie_idx          on caddie.inbound_messages (matched_caddie_id);
create index if not exists schedules_area              on maintenance.schedules (area_id);
create index if not exists schedules_item              on maintenance.schedules (item_id);
create index if not exists work_orders_area            on maintenance.work_orders (area_id);
create index if not exists results_winner_idx          on shootout.results (winner_id);

-- ---------------------------------------------------------------------------
-- Check afterwards: nothing in the app's schemas is open to the API roles.
-- Should return no rows.
-- ---------------------------------------------------------------------------
-- select table_schema, table_name, grantee, privilege_type
--   from information_schema.role_table_grants
--  where grantee in ('anon', 'authenticated')
--    and table_schema in ('hub', 'caddie', 'events', 'merch', 'mhi', 'maintenance', 'shootout', 'lessons');
