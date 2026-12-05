-- Shootout emails (Dec 5): the email settings and wording for each Shootout
-- (which emails go out on their own, copies to the shop, sharing the other
-- team's addresses, and any words an admin changed). Additive; run once in the
-- HUB Supabase SQL Editor. Until it's run, results still save and the default
-- emails still go out; only saving changes on Shootout → Emails is refused.
alter table shootout.shootouts add column if not exists notify jsonb not null default '{}'::jsonb;
