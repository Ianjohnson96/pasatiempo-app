# Caddie program — tabled (December 2026)

The caddie program is on hold. Its automatic housekeeping is switched off so it
sends nothing on its own — no loop reminders, no widened offers, no board
announcements — and stops using Vercel CPU.

What was switched off:

1. **The 10-minute sweep in Supabase** (`caddie-housekeeping`, pg_cron job 1 in
   the pasatiempo-events project, set up by `migration-caddie-pg-cron.sql`).
   Paused, not deleted, on 4 December 2026:

   ```sql
   select cron.alter_job(1, active := false);
   ```

2. **The daily Vercel cron** for `/api/cron/caddie`, removed from `vercel.json`.

The caddie pages, data and the `/api/cron/caddie` route itself are untouched.
Anything a person does by hand in the caddie section still works and still
sends what it sends.

## To bring it back

```sql
select cron.alter_job(1, active := true);
```

and put this back in `vercel.json` under `crons`:

```json
{ "path": "/api/cron/caddie", "schedule": "0 1 * * *" }
```

Before switching it on, look at the loops on the books: when tabled there were
3 upcoming loops (through 24 December 2026) and 23 past loops still marked
Unassigned. The first sweep after re-enabling will act on whatever is current
then — complete past loops, expire stale offers, send reminders.
