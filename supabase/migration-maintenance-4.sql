-- Fix Me round 4: the vendor directory.
--
-- The contractors the club calls (HVAC, kitchen equipment, pool, carts,
-- irrigation…) in one list, each linked to the equipment they service and to
-- the jobs they're called out for. Until now a vendor was three loose text
-- fields on each piece of equipment; those stay (nothing reads them once an
-- item has a vendor) and are copied into the directory below, so nobody
-- types a vendor twice.
--
-- Additive: the current app ignores the new table and columns, so it's safe
-- to run before the code that uses it is merged.

create table if not exists maintenance.vendors (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(name) between 1 and 120),
  trade         text,                       -- "HVAC", "Kitchen equipment"
  contact_name  text,
  phone         text,
  email         text,
  website       text,
  account_no    text,                       -- the club's account number with them
  notes         text,
  active        boolean not null default true,
  created_by    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index if not exists vendors_name_key on maintenance.vendors (lower(name));

alter table maintenance.items       add column if not exists vendor_id uuid references maintenance.vendors(id) on delete set null;
alter table maintenance.work_orders add column if not exists vendor_id uuid references maintenance.vendors(id) on delete set null;
create index if not exists items_vendor on maintenance.items (vendor_id);
create index if not exists work_orders_vendor on maintenance.work_orders (vendor_id);

alter table maintenance.vendors enable row level security;
grant all on maintenance.vendors to service_role;

-- Copy the vendors already typed on equipment into the directory, one per name.
insert into maintenance.vendors (name, phone, email, created_by)
select min(trim(vendor_name)), max(nullif(trim(vendor_phone), '')), max(nullif(trim(vendor_email), '')), 'import'
from maintenance.items
where nullif(trim(vendor_name), '') is not null
group by lower(trim(vendor_name))
on conflict do nothing;

update maintenance.items i
set vendor_id = v.id
from maintenance.vendors v
where i.vendor_id is null
  and nullif(trim(i.vendor_name), '') is not null
  and lower(trim(i.vendor_name)) = lower(v.name);
