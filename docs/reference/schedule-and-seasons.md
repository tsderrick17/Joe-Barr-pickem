# NFL schedule, disruptions, and the season's turn

Read before changing the schedule import, postponements and corrections, the annual rollover, or off-season mode.

## NFL schedule agility and gameweek integrity

### Preseason bootstrap

- The annual bootstrap creates the new preseason when needed, downloads the
  complete regular-season schedule, and accepts it only if every game and
  week validates. The season's length is read from the feed (currently 272
  games over 18 weeks); every week must have games and all 32 teams must play
  the same number of games. A longer season adds its missing weeks before the
  playoff rounds in preseason, so a changed NFL format does not silently fit
  into the old template.
- A partial, malformed, duplicate, or structurally inconsistent schedule makes
  no database change and is retried later.
- Initial import assigns and permanently pins every game to its scoring period
  and original NFL gameweek.

### In-season reconciliation

- The canonical schedule is rechecked no more than once every four hours during
  normal operation.
- An unlocked, scheduled future game with the same provider id, teams, scoring
  period, and gameweek may receive a new kickoff and line-lock time. Its stale
  unfinalized official line is reopened so a fresh line can lock later.
- A postponed game may cross a calendar-week boundary while remaining in its
  original pool week.
- Changes to a locked, settled, disrupted, re-paired, or cross-period game are
  quarantined for commissioner review. Safe unrelated changes continue.
- A game omitted by the provider is reported but never deleted.
- Database triggers independently reject changes that would break gameweek or
  pick-to-game scoring-period consistency.

The schedule provider is canonical for game identity and timing. The odds feed
may enrich spreads but cannot override canonical schedule assignments.

## Disruptions and corrections

- The autopilot (`src/lib/nfl-disruption-autopilot.ts`, rules in `nfl-espn-status.js`, read from the watchdog every 30 minutes) records a
  `postponed` or `cancelled` game once ESPN's NFL scoreboard has said so on two reads at least ten minutes apart (the first read is kept as an
  audit `provider_status_seen`), and puts a postponed game rescheduled inside its own pool week back on the schedule with
  `reschedule_game_atomically`. The Commissioner is told at once by email and phone. A commissioner may also record any of the three by hand
  through Game Exceptions. Provider refreshes never silently overwrite a final or disruption status.
- A postponed game's picks are not voided: they open again (`replace_unlocked_picks` / `replace_unlocked_survivor_pick` lift them off the
  ticket and the save may put them back; the pick triggers accept a pick already on a postponed game, never a new one). A cancelled or
  no-contest game's pending ATS and Survivor picks become `void` atomically with append-only audit events; a legal unstarted replacement can
  be selected.
- `undo_game_disruption` (Game exceptions → Undo, `/api/admin/game-disruptions/undo`) puts a disrupted game back on the schedule and every
  pick the disruption voided back to pending, while its week is open; picks players moved meanwhile stay moved.
- A postponed game ESPN reschedules into a later pool week moves there (`move_postponed_game_to_week`, the only way past the gameweek pin):
  the picks left on it in its old week are voided (not losses, reason `moved_to_later_week`), it is scheduled at its new kickoff in the open
  week of the same season that holds that date, its old line is released, and it can be picked there under the usual locks. Game day →
  Game exceptions lists it as "Moved here by the autopilot" with Undo move (`undo_game_move`), allowed while nobody has picked it in the
  new week, it has not kicked off and its old week is still open.
- **Extra picks** (owner, 2026-11-29: the way to make something right, e.g. a player whose Monday-night game was abandoned is let pick three the
  following week). A week's limit is `scoring_periods.max_picks` for everyone; a row in `pick_allowances` (unique per player and week, 1 to 3,
  with a required reason of up to 200 characters) raises it for that one player in that one regular-season week. Only the service role touches the
  table. `grant_extra_picks` (an active player, a regular week that is not complete, a count that does not go below picks already made) and
  `remove_extra_picks` (refused once the player has gone past the week's own limit, so the extras stand once used) are atomic and audited
  (`extra_picks_granted`, `extra_picks_removed`, with the reason). `pick_limit_for(player, week)` is the one thing that finally refuses a pick
  over the limit (`validate_pick`); `/api/picks` asks for the extras only when a ticket is over the plain limit. The extras are optional: reminders,
  picks-to-make, the ticket's due count and "FILLED" all read `max_picks`, and the room's ticket shows no empty place for them. The Commissioner
  gives and takes them back on the Players page (One player → pick the name → Extra picks; `/api/admin/extra-picks`). Players see them on the Big Board
  (a Pick 3 column appears for the whole week only while someone has an extra, with a place only for those who have one; the bar reads "1 EXTRA
  PICK"), on the clubhouse ticket (a third lamp and place, "Pick up to 3"), on the classic Slate (a line under the instructions, three chips), on the
  Pick'em Pad (a third column) and on My Ticket (a third line once made). `/api/home` sends `extraPicks` (player id → count, this week, never a
  playoff round); `/api/board` sends the viewer's own `extraPicks`. Weekly records: with more than two picks a week is a sweep only when every
  pick won (and a donut only when none did). The integrity rehearsal counts a player's extras in their limit. Extras are for regular weeks only.
- A verified score correction uses the audited atomic correction function. It
  preserves void rows, regrades affected picks, and records league impact.
  Autopilot 5 (owner, 2026-12-02; replaces the 2026-11-01 "no screen" decision): on the watchdog's 30-minute ESPN look
  (`checkScoreCorrections`, `src/lib/score-correction-autopilot.ts`) finals from the last four days are compared with ESPN's. A different final
  is a `score_correction_reviews` row (`note_score_correction_seen`); once ESPN has said the same new score on two looks 10+ minutes apart the
  Commissioner is emailed and pushed once with old vs new and every pick it would flip (`correctionChanges`, `src/lib/score-corrections.js`).
  Game day → Score corrections shows it only while one waits: **Apply** (`apply_score_correction_review`, refused if the saved score changed
  since, then the audited correction) or **Keep as is** (`keep_score_as_is`, audited; the same ESPN score never asks again). ESPN going back to
  the saved score withdraws it. Nothing is ever corrected without the tap. The Tuesday note lists waiting decisions (score corrections, Bowl
  changes, NFL schedule reviews).
- An NFL schedule change the importer may not make by itself (a locked game's new time, a game the schedule puts in another week, changed
  teams: `schedule_change_reviews`) shows on Game day → Schedule changes, in words (`describeScheduleReview`, `src/lib/schedule-reviews.js`),
  only while one waits. **Keep as is** (`keep_schedule_as_is`, audited, `resolution = 'kept'`) leaves the game as saved, and
  `reconcile_full_schedule_atomically` never reopens it for the same provider schedule (a game going final is not a change); a different
  provider value asks again. Nothing there moves a game: a real change is made with Fix a game (postponed games, moves) or a correction.
  A review the provider takes back by itself closes as `cleared`.
- A game still not final more than three days after kickoff (past the score
  provider's window) can be finalized by hand: Game Exceptions → "Enter a
  verified final" calls `record_verified_final`, which requires a verification
  note, refuses a game that already has a final or is postponed, cancelled, or no
  contest, grades through `finalize_games_atomically` like the automatic path,
  clears the game's retry state, and writes a `final_score_entered_manually`
  audit row. There is no ESPN fallback for the NFL.
- Final-score reconciliation is read-only. It compares stored finals with the
  provider and flags discrepancies; it never edits scores or grades.
- Completed periods, games, official lines, picks, and audit history are frozen.
  Corrections are new audit events, never rewrites of original history.

## Season progression and annual rollover

- Season state follows scoring-period state: preseason before play,
  regular-season during regular periods, playoffs during playoff periods, and
  complete only after the final period settles.
- Closing a period and activating its successor is one atomic operation that
  leaves exactly one active period.
- On or after August 1 Eastern, the annual rollover is safe to retry. It returns
  the existing season if already created rather than duplicating it.
- The new season copies the prior season's ordered scoring-period template and
  configured pick limits. Every new period is `upcoming` with blank dates.
- Games, lines, picks, Survivor entries/picks, grades, scores, championships,
  player season results, and prior audit history are not copied.
- Old seasons remain queryable for personal records, archives, championships,
  and dispute resolution. Once there is more than one season the Standings
  offer a Season list: a past season is the same page with that season's data
  (`/api/home?season=YEAR`, `/api/bowl-pool?season=YEAR`), never remembered, so
  a reload is the current season. In the clubhouse the same choice is a year
  list on the Big Board, the ticket, Survivor and the Bowl Sheet: an earlier
  year turns all four to that season (`/api/board?bootstrap=1&season=YEAR`
  opens on its last regular week, every week of it selectable, read only; it
  never enrols anyone in that season's Survivor), and opening the sheet from
  the room starts on this season again.
- Annual cleanup runs only after the prior season, every scoring period, game,
  pick grade, schedule review, and required championship is certified complete.
  A blocker is recorded and alerted; it never causes automation to guess.
- Certified cleanup removes only superseded pre-kickoff save snapshots,
  redundant preliminary spreads, expired worker/security state, and eligible
  180-day operational records. The final player save snapshot, every pick
  change record (`ats_pick_changes`, `survivor_pick_changes`), and every
  official game, line, pick, score, championship, and delivery receipt remain.
- The turnover creates missing active-player Survivor entries for the new
  season and stores one permanent kept/deleted-count receipt. Retrying returns
  that receipt without cleaning twice.

### Off-season mode

- The season runs from August 1 (Eastern) until the Super Bowl is final and
  graded. `public.season_phase()` (and its application mirror in
  `src/lib/season-phase.ts`) answers `in_season` or `off_season`: the current
  season year's row is complete **and** its Super Bowl period is complete. At
  12:00 AM Eastern on August 1 the season year turns over, the new year has no
  completed Super Bowl, and the phase flips back without anyone acting.
- Outside their windows the line-lock, reminder and Bowl dispatchers return
  false inside Supabase, and the score worker, pre-lock spread refresh and
  email-schedule reconciliation (called straight from pg_cron) carry the same
  `season_phase()` gate, so an idle off-season tick never wakes a function. The
  cron routes also answer `skipped` before taking a lease. The preseason
  bootstrap (which performs the August 1 rollover) and the watchdog are not gated.
  If the phase cannot be read the routes treat it as in season.
- Players see no ticket and no Slate receipt (and no note: the Pick'em Pad
  stays as it is; the ticket comes back on August 1), every table whole (stored hide choices are suspended, not
  erased) with no hide, "− OUT" or Bowl-hide buttons, and a read-only Slate.
  `/api/picks`, `/api/survivor`, `/api/bowl-pool` and the display fields of
  `/api/profile` answer 409 `season_closed`. A player eliminated from the playoff
  race gets the same quiet page (no ticket, no banner: the OUT on their row says
  it) until August 1. Notification settings, the Pool Action filter, Pool Chat, the
  Season Snapshot and its controls, and every Commissioner tool stay available.
