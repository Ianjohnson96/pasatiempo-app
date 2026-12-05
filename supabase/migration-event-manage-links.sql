-- Requests for "email me my manage link", kept to rate-limit them (one per
-- email and event every 10 minutes, 60 a day in all). Service role only, like
-- the rest of the events schema: RLS on, no policies.

create table if not exists events.link_requests (
  id bigserial primary key,
  email text not null,
  event_id uuid not null references events.events(id) on delete cascade,
  sent_at timestamptz not null default now()
);

create index if not exists link_requests_email_event_sent_idx
  on events.link_requests (email, event_id, sent_at desc);
create index if not exists link_requests_sent_at_idx
  on events.link_requests (sent_at);

alter table events.link_requests enable row level security;
