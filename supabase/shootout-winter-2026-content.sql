-- ============================================================================
-- 2026–27 Winter Shootout: the rules reorganised into sections for the public
-- page's "How it works", and a plain footer contact line. Content only; the
-- same wording can be edited any time in the Shootout's Settings.
-- Applied to the hub project on 2026-12-02.
-- ============================================================================
update shootout.shootouts
set rules = $rules$## The format
- Two-man net best-ball, match play, single elimination.
- Two flights of sixteen teams, set by the partners' combined indexes on the November 16th Handicap Revision: the lowest sixteen make Flight 1, the next sixteen Flight 2.
- Matches are drawn randomly within each flight.
- The two flight winners meet for the title of Two-Man Match Play Champions.

## Handicaps and tees
- Each player receives 90% of his handicap. Cap Patrol, and the players it affects, is in effect.
- The match is played off the lowest handicap in the group, who receives no strokes; the other three receive strokes from him.
- Play to your lowest current NCGA Index at the time of the match, or your Pasatiempo Men's Club assigned index if you have one.
- Everyone plays the middle tees. Summer or Winter Rules follow whether carts are on or off the cart paths.

## Who can play
- Both players must be Men's Club members, and one of them a shareholder.
- The entry fee is $30 per player.

## Scheduling your match
- Each round is one 18-hole match, at a time the four of you agree, finished by the round's deadline.
- Tell the Pro Shop when your match is set, and pick up your scorecard there before you tee off.
- If both teams have finished the previous round, play the next match as soon as you like.
- The Men's Club can no longer hold preferred tee times for this event. Book well ahead within the tee-time window and be flexible; the Pro Shop staff will help where they can.

## If you can't agree on a time
- The team that is available on the last available weekend advances.
- If neither team can play that weekend, availability on the weekend before decides it.
- Otherwise a coin toss decides who advances.
- Any exception is at the discretion of the Men's Club Tournament Committee.

## Scoring and posting
- Announce your scores to each other after every hole and make sure the right score is written down.
- If you don't finish a hole or are conceded a stroke, record the score you most likely would have made, agreed by all four players. Conceded a par putt from 10 feet? You might post a bogey; say so out loud.
- Once you have your maximum score under the World Handicap System and your ball isn't in play for the team, pick up.
- If the match ends early, you can finish the round and hand in a full card, or leave the unplayed holes blank and the shop posts a 10–17-hole score.
- Beyond 18 holes, strokes fall as shown on the scorecard from the Pro Shop.
- At the end, check the cards, have them attested and signed by all four players, and hand them in to the Pro Shop. The shop posts every score.$rules$,
    contact = 'Ken Woods, Director of Golf, 831-459-9159',
    updated_at = now()
where slug = 'winter-2026-27';
