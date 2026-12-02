-- ============================================================================
-- Men's Club Shootouts (Summer and Winter) — two-man member match play.
-- Run ONCE in the HUB Supabase SQL Editor, THEN add `shootout` to
-- Settings → API → Exposed schemas (the app reads it through the API, like
-- events, mhi and caddie).
--
-- What is stored is only what the shop knows: the draw (each team in its
-- place in its flight) and who won each match. Who plays whom next, byes, the
-- Championship and the champion are worked out by the app
-- (lib/shootout/bracket.ts), so a corrected result never leaves a stale name
-- further along the bracket.
--
-- Also registers the app with the hub (roles admin | staff) and the public
-- page's on/off switch, and loads the 2026–27 Winter Shootout draw.
-- ============================================================================

create extension if not exists pgcrypto;
create schema if not exists shootout;

create table if not exists shootout.shootouts (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name          text not null,
  season        text not null check (season in ('summer', 'winter')),
  season_label  text not null default '',             -- "2026–27"
  format        text not null default 'Two-Man Net Best-Ball Match Play',
  flight_names  text[] not null default array['Flight 1', 'Flight 2']
                check (array_length(flight_names, 1) in (1, 2, 4)),
  flight_size   int not null default 16 check (flight_size in (4, 8, 16, 32)),
  rounds        jsonb not null default '[]',          -- [{name, startsOn, endsOn}]
  rules         text not null default '',
  contact       text not null default '',
  published     boolean not null default false,       -- visible at /shootout/<slug>
  featured      boolean not null default false,       -- the one at /shootout
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    text
);
-- Only one Shootout is "the current one".
create unique index if not exists shootouts_one_featured on shootout.shootouts (featured) where featured;

create table if not exists shootout.teams (
  id           uuid primary key default gen_random_uuid(),
  shootout_id  uuid not null references shootout.shootouts(id) on delete cascade,
  flight       int not null check (flight between 1 and 4),
  seed         int not null check (seed >= 1),  -- place in the flight's draw (the app keeps it within the draw size)
  p1_first     text not null default '',
  p1_last      text not null,
  p1_email     text,
  p2_first     text not null default '',
  p2_last      text not null,
  p2_email     text,
  created_at   timestamptz not null default now(),
  unique (shootout_id, flight, seed)
);

create table if not exists shootout.results (
  shootout_id  uuid not null references shootout.shootouts(id) on delete cascade,
  match_key    text not null,                        -- f1-r2-m0, c-r1-m0 (lib/shootout/bracket.ts)
  winner_id    uuid not null references shootout.teams(id) on delete cascade,
  kind         text not null default 'played'
               check (kind in ('played', 'conceded', 'committee', 'forfeit')),
  score        text,                                 -- "3&2", "1 up", "19 holes"
  played_on    date,
  note         text,
  decided_at   timestamptz not null default now(),
  decided_by   text,
  primary key (shootout_id, match_key)
);

alter table shootout.shootouts enable row level security;
alter table shootout.teams     enable row level security;
alter table shootout.results   enable row level security;

-- The app reads and writes with the service_role key only; the public page is
-- rendered on the server, so players' email addresses never reach a browser.
grant usage on schema shootout to service_role;
grant all on all tables    in schema shootout to service_role;
grant all on all sequences in schema shootout to service_role;
alter default privileges in schema shootout grant all on tables    to service_role;
alter default privileges in schema shootout grant all on sequences to service_role;

-- ---- register the app with the hub gate -----------------------------------
-- The live constraint is named `access_check` (see migration-lessons-schema.sql).
alter table hub.access drop constraint if exists access_check;
alter table hub.access add constraint access_check
  check ((app, role) in (('events','admin'),  ('events','manager'),
                         ('caddie','admin'),  ('caddie','staff'),
                         ('merch','owner'),   ('merch','staff'), ('merch','viewer'),
                         ('lessons','owner'),
                         ('shootout','admin'), ('shootout','staff')));

-- ---- the public page's on/off switch --------------------------------------
alter table hub.sites drop constraint if exists sites_key_check;
alter table hub.sites add constraint sites_key_check
  check (key in ('events', 'mhi', 'sombrero', 'invitational', 'shootout'));

insert into hub.sites (key, label) values
  ('shootout', 'Men''s Club Shootouts')
on conflict (key) do nothing;

-- ---- 2026–27 Winter Shootout: the draw as sent to the field (Nov 19) -------
with s as (
  insert into shootout.shootouts (slug, name, season, season_label, format, flight_names, flight_size, rounds, rules, contact, published, featured)
  values (
    'winter-2026-27', 'Men''s Club Winter Shootout', 'winter', '2026–27',
    'Two-Man Net Best-Ball Match Play', array['Flight 1', 'Flight 2'], 16,
    '[{"name":"Round of 16","startsOn":"2026-11-24","endsOn":"2026-12-14"},{"name":"Quarterfinals","startsOn":"2026-12-15","endsOn":"2027-01-04"},{"name":"Semifinals","startsOn":"2027-01-05","endsOn":"2027-01-18"},{"name":"Flight Finals","startsOn":"2027-01-19","endsOn":"2027-02-01"},{"name":"Championship","startsOn":"2027-02-02","endsOn":"2027-02-15"}]'::jsonb,
    $rules$## Format
Net best-ball, match play. A single-elimination event in two flights, set by the partners' combined indexes: the lowest sixteen teams make Flight 1 and the next sixteen Flight 2. The winners of each flight meet for the title of Two-Man Match Play Champions.

- Each player receives 90% of his handicap in every match. Cap Patrol, and the players affected by it, is in effect.
- The match is played off the lowest handicapped player in the group, who receives 0 strokes; the other three receive strokes accordingly.
- Players play to their lowest current NCGA Index at the time of the match, or their Pasatiempo Men's Club assigned index if applicable.
- Teams are flighted on the November 16th Handicap Revision. Matches are drawn randomly within each flight.
- All players play from the middle tees. Summer or Winter Rules follow whether carts are on or off the cart paths.
- All participants must be Men's Club members, one of whom is a shareholder. Entry fee is $30 per person.

## Playing your match
Each round is one 18-hole match, at a time the four players set themselves. Before each match, pick up your scorecard in the Pro Shop — please let the shop know when your match is scheduled so the cards are ready for your tee time.

If both teams have finished the previous round, don't wait: schedule the next match as soon as you like.

It is the players' responsibility to complete each match by its deadline. If the two teams can't agree on a time, the team available to play on the last available weekend advances. If neither team can play that weekend, availability on the prior weekend decides it; otherwise a coin toss chooses which team advances. Any exception is at the discretion of the Men's Club Tournament Committee.

The Men's Club can no longer secure preferred or advance tee times for this event. The Pro Shop staff will do their best to help — communicate with your opponents, schedule well ahead within the tee-time booking window, and be as flexible as possible.

## Scoring and posting
- The Pro Shop posts scores for both players on each team in every match, following the World Handicap System.
- At the end of each hole, announce your scores to each other and make sure the correct score is written down.
- If you don't complete a hole, or are conceded a stroke, record the score you most likely would have made. All players must agree to it — for example, conceded a par putt from 10 feet, you may choose to post a bogey. Announce it so everyone knows.
- Once you have your maximum score under WHS and your ball isn't in play for the team, pick up in the interest of pace of play.
- If the match ends before 18 holes, each player may finish the round and turn in a full card, or leave the unplayed holes blank; the shop then posts a 10–17-hole score under USGA guidelines.
- In matches that go beyond 18 holes, strokes are given as shown on the scorecard issued by the Pro Shop.
- At the end of the match, check the cards for accuracy, have them attested by the scorers and signed by all players, and turn them in to the Pro Shop for review and posting.$rules$,
    'Questions, or to schedule your match: the Pro Shop, or Ken Woods, Director of Golf — 831-459-9159.',
    true, true
  )
  on conflict (slug) do nothing
  returning id
)
insert into shootout.teams (shootout_id, flight, seed, p1_first, p1_last, p2_first, p2_last)
select s.id, x.* from s, (values
  (1, 1, 'Tyler', 'Doyle', 'Shawn', 'Medved'),
  (1, 16, 'Rob', 'Born', 'Scott', 'Smith'),
  (1, 8, 'Dan', 'Pereyra', 'David', 'Sasseen'),
  (1, 9, 'Drew', 'Achabal', 'Greg', 'Lukina'),
  (1, 4, 'Korsen', 'Yu', 'Mark', 'Casey'),
  (1, 13, 'Ron', 'Kaminski', 'Isaac', 'Weintraub'),
  (1, 5, 'Byron', 'Finney', 'Thomas', 'Rahe'),
  (1, 12, 'Joe', 'McCarthy', 'Michael', 'Black'),
  (1, 2, 'Flip', 'Collyer', 'William', 'Kucera'),
  (1, 15, 'Mike', 'Fletcher', 'Todd', 'Turowski'),
  (1, 7, 'LJ', 'Gagnier', 'John', 'Mandella'),
  (1, 10, 'Brian', 'Sherer', 'Bobby', 'Donnelly'),
  (1, 3, 'Tom', 'Dembski', 'Bob', 'Cayton'),
  (1, 14, 'Gregg', 'Bargas', 'Ken', 'Smith'),
  (1, 6, 'Mike', 'Munoz', 'Thomas', 'Werbe'),
  (1, 11, 'Dave', 'Fawcett', 'Naiming', 'Fu'),
  (2, 1, 'Rob', 'Buntz', 'Joseph', 'Heney'),
  (2, 16, 'Ken', 'Grohe', 'Greg', 'Muller'),
  (2, 8, 'David', 'Conte', 'Gregory', 'Rajala'),
  (2, 9, 'Mark', 'Grilli', 'James', 'Jackson'),
  (2, 4, 'George', 'Pappas', 'Matthew', 'Ryan'),
  (2, 13, 'John', 'Albers', 'Mark', 'Luthman'),
  (2, 5, 'John', 'Airey', 'Paul', 'Friedenbach'),
  (2, 12, 'Don', 'Christl', 'Barry', 'Margerum'),
  (2, 2, 'Kristian', 'Sorensen', 'Jack', 'Yao'),
  (2, 15, 'Ben', 'Aslan', 'Curtiss', 'Smith'),
  (2, 7, 'Dennis', 'Lippitt', 'Paul', 'Casoni'),
  (2, 10, 'Michael', 'Rose', 'Ed', 'McCurtain'),
  (2, 3, 'Sage', 'Turowski', 'Stu', 'Hurvitz'),
  (2, 14, 'Matt', 'Romig', 'Frank', 'Rosales'),
  (2, 6, 'Tony', 'Nelson', 'Yung', 'Chen'),
  (2, 11, 'Adam', 'Fine', 'Ning', 'Lu')
) as x(flight, seed, p1_first, p1_last, p2_first, p2_last);
