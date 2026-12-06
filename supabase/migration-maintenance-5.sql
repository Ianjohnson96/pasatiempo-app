-- Fix Me, round 5: Hollins House as its own group of areas (Ian, Dec 6).
-- Additive: widens the department check to allow 'hollins' and adds its
-- starting areas. Safe to run more than once.

alter table maintenance.areas drop constraint if exists areas_department_check;
alter table maintenance.areas
  add constraint areas_department_check check (department in ('outside', 'shop', 'clubhouse', 'hollins'));

insert into maintenance.areas (name, department, sort) values
  ('Kitchen',       'hollins', 170),
  ('Taproom',       'hollins', 180),
  ('Ballroom',      'hollins', 190),
  ('Hollins Room',  'hollins', 200),
  ('Wedding Lawn',  'hollins', 210),
  ('Admin Office',  'hollins', 220),
  ('F&B office',    'hollins', 230)
on conflict (name) do nothing;
