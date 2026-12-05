-- Fix Me round 3: the team's queue.
--
-- Patrick and his assistant put jobs in the order they'll take them; everyone
-- sees "Next up" / "3rd in line" on the board. One nullable position per job
-- (null = not in line). Places are worked out from the order, so gaps don't
-- matter. Additive: the current app ignores the column, so it's safe to run
-- before the code that uses it is merged.

alter table maintenance.work_orders add column if not exists queue_pos integer;

create index if not exists work_orders_queue_idx
  on maintenance.work_orders (queue_pos)
  where queue_pos is not null;
