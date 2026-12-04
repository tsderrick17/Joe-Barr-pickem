# The season's handoff, the off-season, forfeits and the race note

Read for the August handoff, the off-season, or a playoff-time correction.

## Automatic season handoff

The season handoff no longer depends on a commissioner loading the schedule.
Each day in August and September, the bootstrap job creates the new preseason
when needed, requests the full regular-season provider schedule, validates it,
and imports the schedule atomically. The season's length comes from the feed
(currently 272 games over 18 weeks): every week must have games and all 32 teams
must play the same number of games. If the feed has more weeks than last year's
template (for example an 18-game season over 19 weeks), the missing weeks are
added before the playoff rounds, in preseason only; weeks are never removed. A
partial or malformed provider response changes nothing and is retried the next
day. Once the full schedule is present, later runs become safe no-ops.

The Commissioner **Schedule** panel shows the current handoff state and
retains both recovery paths:

- **Run automatic check now** repeats the normal guarded handoff immediately.
- The full-schedule preview/import controls allow a commissioner to inspect and
  run the provider import manually during an emergency.

Both automatic and manual imports use the same validation and atomic database
function, so the recovery path cannot bypass gameweek-pinning protections.

The first safe run on or after August 1 also certifies the prior season before
annual cleanup. It refuses cleanup while a period, game, grade, schedule review,
or championship remains unfinished. After certification it removes replaced
pre-kickoff save snapshots, redundant preliminary spreads, old score backoffs,
expired leases/circuit state/PIN-attempt records, and the existing 180-day
operational records. It creates any missing new-season Survivor entries and
stores one permanent receipt. Retries return that receipt without repeating
the cleanup. The Schedule panel shows either the certification or each exact
blocker, and the watchdog alerts only when review is required.

After the full schedule is loaded, the canonical provider schedule is checked
throughout the season (at most once every four hours). It can move an unlocked
future kickoff and reopen only that game's unfinalized line. A postponed game
may cross a calendar-week boundary but remains pinned to its original scoring
period and gameweek. Changes involving a locked or settled game, different
teams, or a different scoring period are quarantined for commissioner review;
the rest of the schedule continues reconciling normally.

## A player forfeited by mistake

Players can forfeit the Pick'em from the bottom of the Slate once the playoffs are open (three clicks, final for them).
Only the Commissioner can undo it: **Players** page, the player's row shows "Forfeited the Pick'em playoffs", press
**Reinstate** and confirm. The player can pick again for games that have not started; picks the forfeit already voided
are not restored (re-enter them with the player if the pool agrees). Every forfeit and reversal is in `audit_logs`
(`pickem_forfeited`, `pickem_forfeit_reversed`). To see who has forfeited:
`select p.first_name, f.forfeited_at, f.picks_voided, f.reversed_at from pickem_forfeits f join players p on p.id = f.player_id order by f.forfeited_at;`

## Playoff race note

pg_cron `post-playoff-race-chat-note` posts the Commissioner's race note in the pool
chat the morning after every playoff game day (every fifteen minutes from 6:00 to 9:45 AM Eastern; the first run after
the day's results are graded posts, later runs answer `already_posted`). If no note appeared by 10 AM, check read-only
that the day's games are final and graded (`waiting_for_results` is the usual reason). The function only looks at
yesterday, so a late note is posted through the guarded production workflow with a time on the morning after that day:
`select * from public.post_playoff_race_notes('<that morning, e.g. 2027-01-17 12:00:00+00>');`. It posts at most once
per round and day (`pool_chat_messages.announcement_key`); a note can be removed like any chat message.

## Off-season mode

From the moment the Super Bowl is final and graded until 12:00 AM Eastern on August 1 the pool is in the
off-season (`public.season_phase()`). Nothing needs doing:

- the score, line-lock, reminder, reminder-schedule and Bowl workers do not call Vercel (the pg_cron jobs and
  dispatchers return inside Supabase) and, if called, answer `skipped`; the watchdog and the preseason bootstrap
  keep running, and the watchdog does not alert on idle workers;
- players see a read-only record with no ticket and no note (the ticket comes back on August 1); the Commissioner tools stay open;
- on August 1 the bootstrap job runs the annual rollover (blank season, certified cleanup, schedule import), and
  the phase flips back with no button to press. The Bowl Pool stays closed until December 1.

If a worker looks idle in the off-season, check `season_phase()` first. To confirm what the database thinks,
ask a Commissioner to run `select public.season_phase();` in the SQL editor (read-only).
