-- Fix Me, round 6: groups of areas are kept in the app (Ian, Dec 6).
-- Additive. The groups (Outside services, Golf shop, Clubhouse & F&B, Hollins
-- House...) move from a fixed list in the code to maintenance.departments,
-- which admins edit in Settings → Areas. areas.department stays the group's
-- key and now points at that table instead of a fixed check, so a group can't
-- be deleted while it still has areas. Safe to run more than once.

create table if not exists maintenance.departments (
  key         text primary key,
  label       text not null unique,
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);
alter table maintenance.departments enable row level security;
grant all on maintenance.departments to service_role;

insert into maintenance.departments (key, label, sort) values
  ('outside',   'Outside services', 10),
  ('shop',      'Golf shop',        20),
  ('clubhouse', 'Clubhouse & F&B',  30),
  ('hollins',   'Hollins House',    40)
on conflict (key) do nothing;

alter table maintenance.areas drop constraint if exists areas_department_check;
alter table maintenance.areas drop constraint if exists areas_department_fkey;
alter table maintenance.areas
  add constraint areas_department_fkey foreign key (department)
  references maintenance.departments (key) on update cascade;

notify pgrst, 'reload schema';
