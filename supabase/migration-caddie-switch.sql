-- ============================================================================
-- Caddie Program — add an on/off switch (hub.sites, key 'caddie') and turn it
-- OFF. The program is tabled; the super admin can switch it back on from the
-- dashboard. Run ONCE in the HUB Supabase SQL Editor, after
-- migration-shootout.sql.
--
-- Unlike the public sites, a missing 'caddie' row counts as OFF.
-- ============================================================================

alter table hub.sites drop constraint if exists sites_key_check;
alter table hub.sites add constraint sites_key_check
  check (key in ('events', 'mhi', 'sombrero', 'invitational', 'shootout', 'caddie'));

insert into hub.sites (key, label, enabled) values
  ('caddie', 'Caddie Program', false)
on conflict (key) do update set enabled = false;
