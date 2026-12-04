-- ============================================================================
-- Fix Me — work orders, equipment and scheduled upkeep for the cart barn,
-- the golf shop and the clubhouse / F&B. Internal name: `maintenance`.
--
-- Run ONCE in the HUB Supabase SQL Editor (project whzelknn…), THEN add
-- `maintenance` to Settings → API → Exposed schemas.
--
-- Registers the hub app `maintenance` with roles admin | tech | reporter
-- (lib/hub/apps.ts) and creates the PRIVATE storage bucket
-- `maintenance-photos` (photos are read through short-lived signed URLs).
-- Spec: docs/superpowers/specs/2026-12-04-maintenance-work-orders-design.md
-- ============================================================================

create extension if not exists pgcrypto;
create schema if not exists maintenance;

-- ---- where things are -------------------------------------------------------
create table if not exists maintenance.areas (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  department  text not null check (department in ('outside', 'shop', 'clubhouse')),
  sort        int not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---- equipment --------------------------------------------------------------
create table if not exists maintenance.items (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  area_id           uuid references maintenance.areas(id) on delete set null,
  category          text not null default 'other'
                    check (category in ('cart', 'kitchen', 'pos_it', 'building', 'equipment', 'other')),
  tag               text,                      -- cart number, asset tag: "42"
  make              text,
  model             text,
  serial            text,
  purchased_on      date,
  warranty_ends_on  date,
  warranty_notes    text,
  vendor_name       text,
  vendor_phone      text,
  vendor_email      text,
  notes             text,
  photo_path        text,
  active            boolean not null default true,
  created_by        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists items_area on maintenance.items (area_id);

-- ---- recurring jobs ---------------------------------------------------------
-- `rule` is a RepeatRule (lib/maintenance/schedule.ts): every N days / weeks /
-- months / years, chosen weekdays, a day of the month or "2nd Tuesday",
-- seasonal months, and whether the next date counts from the calendar or from
-- when the last job was done. `start_on` anchors the rule; `next_due_on` is the
-- next occurrence not yet turned into a work order (null while a
-- from-completion job is waiting to be done).
create table if not exists maintenance.schedules (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  details         text,
  area_id         uuid references maintenance.areas(id) on delete set null,
  item_id         uuid references maintenance.items(id) on delete set null,
  priority        text not null default 'normal' check (priority in ('urgent', 'high', 'normal', 'low')),
  assignee_email  text,
  rule            jsonb not null default '{"freq":"month","every":1,"basis":"calendar"}',
  start_on        date not null,
  lead_days       int not null default 0 check (lead_days between 0 and 60),
  next_due_on     date,
  last_created_on date,
  active          boolean not null default true,
  created_by      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---- app settings (one row) --------------------------------------------------
-- {summary: {frequency, weekday, recipients, include…}, dueDays: {urgent, high,
-- normal, low}}. Defaults live in lib/maintenance/settings.ts, so an empty row
-- is a valid one.
create table if not exists maintenance.settings (
  id          int primary key default 1 check (id = 1),
  data        jsonb not null default '{}',
  updated_by  text,
  updated_at  timestamptz not null default now()
);
insert into maintenance.settings (id) values (1) on conflict (id) do nothing;

-- ---- work orders ------------------------------------------------------------
create sequence if not exists maintenance.work_order_number start 1001;

create table if not exists maintenance.work_orders (
  id              uuid primary key default gen_random_uuid(),
  number          int not null unique default nextval('maintenance.work_order_number'),
  title           text not null check (length(title) between 1 and 140),
  details         text,
  area_id         uuid references maintenance.areas(id) on delete set null,
  spot            text,                       -- "under the ice machine"
  item_id         uuid references maintenance.items(id) on delete set null,
  priority        text not null default 'normal' check (priority in ('urgent', 'high', 'normal', 'low')),
  status          text not null default 'open'
                  check (status in ('open', 'in_progress', 'on_hold', 'done', 'cancelled')),
  hold_reason     text,
  assignee_email  text,
  reported_by     text not null,
  due_on          date,
  schedule_id     uuid references maintenance.schedules(id) on delete set null,
  scheduled_for   date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  started_at      timestamptz,
  done_at         timestamptz,
  unique (schedule_id, scheduled_for)         -- a rerun of the cron never doubles a job
);
create index if not exists work_orders_open on maintenance.work_orders (status, priority, created_at);
create index if not exists work_orders_assignee on maintenance.work_orders (assignee_email) where status in ('open', 'in_progress', 'on_hold');
create index if not exists work_orders_item on maintenance.work_orders (item_id);

-- Comments and the activity log share one table, shown interleaved.
create table if not exists maintenance.events (
  id             uuid primary key default gen_random_uuid(),
  work_order_id  uuid not null references maintenance.work_orders(id) on delete cascade,
  kind           text not null check (kind in ('created', 'comment', 'status', 'assign', 'priority', 'edit')),
  actor          text,
  body           text,
  from_value     text,
  to_value       text,
  created_at     timestamptz not null default now()
);
create index if not exists events_wo on maintenance.events (work_order_id, created_at);

create table if not exists maintenance.photos (
  id             uuid primary key default gen_random_uuid(),
  work_order_id  uuid not null references maintenance.work_orders(id) on delete cascade,
  event_id       uuid references maintenance.events(id) on delete set null,
  path           text not null,
  width          int,
  height         int,
  taken_by       text,
  created_at     timestamptz not null default now()
);
create index if not exists photos_wo on maintenance.photos (work_order_id, created_at);

create table if not exists maintenance.watchers (
  work_order_id  uuid not null references maintenance.work_orders(id) on delete cascade,
  email          text not null,
  primary key (work_order_id, email)
);

-- ---- alerts -----------------------------------------------------------------
create table if not exists maintenance.push_subscriptions (
  endpoint      text primary key,
  email         text not null,
  p256dh        text not null,
  auth          text not null,
  user_agent    text,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);
create index if not exists push_email on maintenance.push_subscriptions (email);

create table if not exists maintenance.notify_prefs (
  email         text primary key,
  push          boolean not null default true,
  email_alerts  boolean not null default true,
  digest        boolean not null default true
);

-- ---- access: service_role only (the app checks roles in lib/hub/access.ts) --
alter table maintenance.areas              enable row level security;
alter table maintenance.items              enable row level security;
alter table maintenance.schedules          enable row level security;
alter table maintenance.work_orders        enable row level security;
alter table maintenance.events             enable row level security;
alter table maintenance.photos             enable row level security;
alter table maintenance.watchers           enable row level security;
alter table maintenance.push_subscriptions enable row level security;
alter table maintenance.notify_prefs       enable row level security;
alter table maintenance.settings           enable row level security;

grant usage on schema maintenance to service_role;
grant all on all tables    in schema maintenance to service_role;
grant all on all sequences in schema maintenance to service_role;
alter default privileges in schema maintenance grant all on tables    to service_role;
alter default privileges in schema maintenance grant all on sequences to service_role;

-- ---- photos bucket (private) -------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('maintenance-photos', 'maintenance-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ---- register the app with the hub gate -------------------------------------
-- The live constraint is named `access_check` (checked against the database
-- 2026-12-04; it held exactly the pairs below minus maintenance).
alter table hub.access drop constraint if exists access_check;
alter table hub.access add constraint access_check
  check ((app, role) in (('events','admin'),  ('events','manager'),
                         ('caddie','admin'),  ('caddie','staff'),
                         ('merch','owner'),   ('merch','staff'), ('merch','viewer'),
                         ('lessons','owner'),
                         ('shootout','admin'), ('shootout','staff'),
                         ('maintenance','admin'), ('maintenance','tech'), ('maintenance','reporter')));

-- ---- starting areas (edit freely in the app later) ---------------------------
insert into maintenance.areas (name, department, sort) values
  ('Cart barn',            'outside',   10),
  ('Bag room',             'outside',   20),
  ('Driving range',        'outside',   30),
  ('Practice greens',      'outside',   40),
  ('Golf shop',            'shop',      50),
  ('Shop office',          'shop',      60),
  ('Starter booth',        'shop',      70),
  ('Kitchen',              'clubhouse', 80),
  ('Restaurant',           'clubhouse', 90),
  ('Bar',                  'clubhouse', 100),
  ('Patio',                'clubhouse', 110),
  ('Men''s locker room',   'clubhouse', 120),
  ('Women''s locker room', 'clubhouse', 130),
  ('Clubhouse restrooms',  'clubhouse', 140),
  ('Clubhouse exterior',   'clubhouse', 150),
  ('Parking lot',          'clubhouse', 160)
on conflict (name) do nothing;
