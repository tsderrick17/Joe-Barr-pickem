# NCAA Bowl Pool

Read before changing anything in the Bowl Pool: its lines, picks, schedule pull, scores, emails or Commissioner tools.

- The NCAA Bowl Pool is a separate, voluntary annual competition. It has its
  own seasons, entries, college teams, games, lines, picks, standings,
  championships, and audit history; it never changes NFL Pick'em or Survivor
  records.
- Players see the Bowl Pool opt-in from 3:00 AM Eastern on the Monday after Selection Sunday (the conference championships are the first Saturday of December, so the Saturday's date + 2: December 7 in 2026, December 6 in 2027; `bowlOpeningDay`).
  Commissioners can access it before then. A player may withdraw only before
  the first game kicks off. Their private draft remains during that withdrawal
  window and is deleted at the first kickoff.
- Every FBS bowl and College Football Playoff game, including campus CFP games
  and the national championship, is represented in chronological order (the
  schedule pull and a Commissioner Reschedule keep it so unless the Commissioner
  has arranged the order by hand). An
  opted-in player may save any number of selections at once and return later;
  every individual game locks at its own kickoff and becomes public then.
- NCAA ATS picks follow the NFL privacy and locked-line rules. A whole-number
  source spread is adjusted by half a point for this pool so it cannot push;
  an actual `PK` game remains `PK`. A win is one standings point.
- A Bowl line locks at 8:00 AM Eastern on its game day, like an NFL spread
  (the schedule import and the provider sync both set `line_lock_at` that way).
  Until then the line is preliminary: the latest provider spread is kept on the
  line row with `locked_at` empty and shown in black; at the lock `locked_at` is
  filled and the line, shown in teal, never changes. Only a locked line, or a pick,
  freezes a game's teams and kickoff, so a provider moving a kickoff while the
  spread is still preliminary is accepted. Health, integrity and the official-lines
  email count only locked lines. The pool is live from December 1 (Eastern) until
  its champion is crowned and never runs in the NFL off-season.
- Bowl standings are visible to all players in an expandable grid. Before a
  game's kickoff, only the owner can see their selection; after kickoff the
  represented pick is public. Final cells show a full green win or red loss.
- Final standings sort by ATS wins, then the smallest absolute difference from
  the combined points scored in the CFP national championship. The guess is optional:
  a missing guess loses the tiebreaker to any guess but never outranks more wins.
  Remaining ties, including leaders who all skipped the guess, create
  co-champions.
- Active participants with pool email enabled receive an individual reminder
  three hours before an unpicked game's kickoff, a 10:00 AM Eastern morning
  nudge on each game day whose first game kicks off after 1:00 PM Eastern
  (naming the day's bowls, only to entrants still missing a pick for one of
  them), and a 5:00 AM Eastern recap on
  the following day after that gameday's results are terminal. Recaps may
  contain the entire day's slate; immutable snapshots and keyed delivery
  receipts make retries safe and prevent duplicate messages.

- Both Bowl Pool announcements (`bowl_pool_open` and `bowl_pool_last_call`) are previewable on Messages (read-only entries of the Email image studio) and can be
  test-sent to the Commissioner alone: the preview and the test use `bowlInvitationMessage` (the real first game and championship date, the same words the sweep queues);
  their wording is never saved, so the template save and reset routes refuse them.
- The Bowl Pool's last call (`bowl_pool_last_call`, same words file) is one email and one phone notification 24 hours before the first Bowl kickoff
  ("The first game kicks off Tue, Dec 15 at 5:30 PM ET, and entry closes then. Claim your seat now."; email subject "Last call: claim your Bowl Pool seat", a
  short "How it works", and a Claim your seat button). It goes only to active players with pool emails on who have no Bowl entry of any kind this season
  (`bowlLastCallRecipients`, read when it is sent). The sweep queues it once that time has come, under `bowl:<season>:last-call`, from the earliest scheduled game
  when its time is confirmed and no game has kicked off; it is dropped if the first game starts first, and cancelled and rebuilt if the first game's kickoff moves.
- The pool chat gets two Commissioner moderator notes for the Bowl Pool (owner, 2026-12-09), posted once each by the same 15-minute job that
  queues the emails: "The Bowl Pool is open." (from 9 AM Eastern on Dec 7) and "Two days left to join the Bowl Pool." (48 hours before the
  first kickoff, needing a confirmed time; skipped once fewer than 24 hours are left, when the last call has the day). Both name the first
  game and when entry closes, only while no game has kicked off (`bowlOpenChatNote`, `bowlTwoDaysLeftChatNote`; keys `bowl:<season>:chat-open`
  and `bowl:<season>:chat-two-days`). A note that fails to post never holds up the emails and is tried again on the next run.
- The Bowl Pool's opening announcement (`bowl_pool_open`, words in `src/lib/bowl-opening-announcement.js`) is one email and one phone notification to every
  active player with pool emails on (the phone follows the email, as for every reminder), at 9:00 AM Eastern on that opening day, six hours after players first see the
  Bowl Pool. The reminder sweep queues it once that time has come, under the key `bowl:<season>:open`, from the schedule as it stands then (the season's years,
  the National Championship's date, and the earliest scheduled game as "the first game"), so the words never go stale; it is queued only while no game has
  kicked off, and is dropped, not retried, if the first game starts before it goes out. The phone notification is "The Bowl Pool is open" with "Claim your seat
  and pick every bowl and playoff game against the spread. First game: Tue, Dec 15."; the email's subject is "The Bowl Pool is open: claim your seat", with the
  six steps under "How it works" and a Claim your seat button to the Bowl Pool. Its words are saved on the reminder (`recap_snapshot`), so a retry never changes them.

- The Bowl Card's win tiles and its Games remaining counter are split-flap digits (`src/components/bowl-score-tile.tsx`, motion in
  `src/lib/split-flap.js`): one motor drives the whole board, so every flap flips at the same speed (each digit within 3% of it). They flip
  while the card loads, then each digit flips forward only as far as its number and stops, its last three flips slowing, so the board settles
  raggedly down the rows, every time the card is opened or the page refreshed. A tap on a landed tile flips it once round the drum and back to the same number, with a
  tick; it changes nothing. With reduced motion the tiles stand still and cannot be tapped.
- Before the player-visible launch, placeholders and missing lines are expected
  and the Bowl health contract remains available. From player visibility onward,
  monitoring checks schedule integrity even before first kickoff. Verified
  postponed, cancelled, and no-contest games must be recorded by the
  Commissioner so picks are handled as void disruptions.
- A Bowl game that is not `scheduled` (postponed, cancelled, no contest) is closed to picks although its kickoff may still be in the future. The
  Bowl page treats it as locked, says "Postponed", "Cancelled" or "No contest" where the venue would be (the Bowl Card says it where the line
  would be; `bowlDisruptionLabel`), and leaves it out of Submit; the route skips a pick sent for it (a page opened before the Commissioner recorded it)
  instead of refusing the player's whole Submit; and `save_bowl_pool_submission` deletes an omitted pick only on a game that is still open, so a
  postponed game's pick survives, and a cancelled game's voided pick stays in view. The Commissioner's Reschedule (`reschedule_bowl_game`) moves a
  postponed game back to `scheduled` with the new kickoff marked confirmed and its line locking at 8 AM Eastern on the new game day (a line already
  locked is kept); the matchup freeze (`protect_bowl_game_identity`) lets that step change the kickoff although the game has picks. It also lets ESPN's confirmed
  new time move a scheduled game that has not started to another future kickoff (owner, 2027-01-01): picks and a locked line are kept, and the move waits
  under Fix a bowl to be reviewed. Teams, a started game, a move into the past and a postponed game stay frozen. Rescheduling, like a moved kickoff in the schedule pull, cancels the game's queued reminders (lines-are-set, pick-due, recap) and gives up
  their keys (`cancelQueuedBowlReminders`), so the reminder sweep queues fresh ones for the new time. Known limit: a game moved onto a day that
  already has games is not added to that day's already-queued lines-are-set email (the page still shows its line).
- Only ESPN's `STATUS_FINAL` settles a Bowl game; a score on a cancelled, postponed or unfinished game is never graded. ESPN's `STATUS_CANCELED`
  cancels a game automatically on the second worker run in a row that sees it (`bowl_pool_games.espn_cancelled_seen_at` keeps the first sighting; any run
  where ESPN stops saying it clears it), through `record_bowl_game_cancelled_by_espn`: the same cancellation as the Commissioner's button (picks voided,
  history, results, audit with no actor) plus an open `bowl_pool_schedule_changes` row whose `reason` says so. `STATUS_POSTPONED` stays with the
  Commissioner. A game scheduled or live six hours after kickoff reads "Final score pending" for players (`bowlGameNote`) and raises the overdue-final alert.
- A second score source (owner, 2026-12-03): when ESPN calls a bowl final, its score is saved only once CollegeFootballData.com has the same
  game (same ESPN id, or both schools within 36 hours) final with the same score for each side, matched by school if it lists them the other
  way round (`backupVerdict` in `src/lib/bowl-score-backup-match.js`; one call reads the whole postseason, at most once a worker run and only when
  a final is waiting). A different score is never graded: the game waits, the Commissioner is warned with both scores, and the overdue-final
  alert follows at six hours. A backup that is unreachable or does not have the game final within 30 minutes of ESPN's first final
  (`bowl_pool_games.espn_final_seen_at`, `BACKUP_WAIT_MINUTES`) lets ESPN's score stand alone, with a warning. With no `CFBD_API_KEY` there is
  no backup and ESPN's final is saved at once, as before. The worker is called every 5 minutes while a bowl has kicked off and is not yet final.
- A scheduled Bowl game with no official line an hour after its line lock time (`BOWL_LOCK_GRACE_MINUTES`; the hourly sync makes ESPN's
  preliminary line official at the lock, so by then ESPN never posted one) raises its own alert before kickoff ("lock" issue, "A Bowl Pool game
  passed its line lock with no line"), so the Commissioner can set it under Bowl Pool → Lines to set; at kickoff it becomes the started-without-a-line alert.
- Bowl schedule changes (`audit_bowl_schedule_change`, migration `20261203010000`) are logged for review only when the kickoff moves or a team that
  was already set is replaced; ESPN filling in a Team TBD is expected and not logged. The Fix a bowl card (`describeBowlChange` in
  `src/lib/bowl-schedule-change.js`) names the bowl and says what moved: the old and new kickoff, or "Now A at B" with what it was.

- The Commissioner's Bowl Pool page can Reschedule a postponed game (new Eastern date and time, `/api/admin/bowl-pool/exceptions`) and set a missing
  line (`/api/admin/bowl-pool/lines`, `bowlManualLineProblem`): a game with teams and no line row, whose line locks within 24 hours or that is final,
  takes a favorite and a half-point spread (or a pick'em at 0). The line is inserted already locked with `manual_override` and source "Commissioner"
  and a history row; an existing line is never replaced by it.

## Bowl schedule, lines and scores from ESPN

- **The half-point hook.** Every pool spread has a half point so no pick can tie. A spread from ESPN or the backup that is a whole number
  (not a pick'em) gets +0.5 (7 reads 7.5); anything else is rounded up to the next half. The provider's own number is kept in
  `source_spread`, the pool's in `locked_spread`. A pick'em stays 0.

- ESPN is the default NCAA Bowl Pool schedule, preliminary-line, and final-score
  source. The Odds API's NCAAF markets are used only when
  `BOWL_POOL_ODDS_API_ENABLED=true`; an existing preliminary line may lock when
  no fresh market is available. Locked lines and commissioner-curated bowl
  names, order, or exception status survive provider refreshes.
- **Early lines from a backup (owner, 2026-12-07).** ESPN's feed can lag the sportsbooks by days (in 2026 it had lines for only the four
  first-round games the morning after the matchups came out). For a game with teams and no ESPN spread, the schedule pull takes
  CollegeFootballData's sportsbook line (`/lines`, the `CFBD_API_KEY` the score backup uses; `src/lib/bowl-line-backup.js`): the consensus
  first, then DraftKings, ESPN Bet, Bovada. Its spread is its home team's, flipped when a neutral-site bowl lists the schools the other way
  round. It is read only in the first quarter hour of every second hour, 7 AM to 9 PM Eastern (`lineBackupDue`), and only on a run that has a game
  without an ESPN line, so one call covers every bowl. The line is saved like ESPN's (preliminary, a whole number given the half-point hook, locked on game
  day morning) with source "CollegeFootballData (book)". ESPN's line, once it has one, replaces a preliminary backup line; the backup only
  refreshes its own line, never ESPN's. With no key, a game waits for ESPN as before. A read that fails, or that finds no line for a bowl ESPN also lacks, is raised as an operational warning (Commissioner → Automation, Sentry): "The early-line backup could not be read" and "Neither ESPN nor the early-line backup has a line yet for some bowls" (naming them).
- The ESPN schedule pull (`syncAnnualSchedule`, rules in `src/lib/bowl-pool-espn-schedule.js`) reads each bowl's name from ESPN's headline
  (the event's own name is the matchup) and pairs it with our row **by name**: ESPN's name ends with ours ("Union Home Mortgage Gasparilla Bowl"
  is "Gasparilla"), so a changed sponsor does not matter, and kickoff time alone never pairs two games (the four first-round games share one
  headline and are told apart by time). A row already linked to an ESPN game keeps it. Only FBS bowls and College Football Playoff games enter
  the pool: the FCS playoff and the Celebration Bowl (the FCS conference-champions game, left out by the owner's choice) are ignored. A game ESPN
  lists that we lack is added, named in the seeded style, and the display order is renumbered by kickoff unless the Commissioner has curated one.
  A kickoff replaces ours only when ESPN has confirmed the time (`timeValid`): a game with a day but no time keeps its placeholder, is marked
  `time_confirmed = false` (players see "Time TBD") and gets no pick-due reminder; a new game with no time waits at noon Eastern on its day. The
  database lets such a placeholder kickoff be corrected even after picks or a locked line exist (a confirmed kickoff stays frozen), because
  otherwise an early pick would freeze the placeholder. A team ESPN still lists as "TBD" is no team: a game gets both teams or neither, never a
  TBD team a player could pick. A kickoff that moves cancels the game's queued reminders and releases their key so the new time queues fresh
  ones. A pull that finds nothing new writes nothing.

## Schedule staging before launch

The separate NCAA Bowl Pool is staged by the Commissioner before its December
7 launch. The schedule importer accepts an ordered CSV with `order`,
`bowl_name`, `kickoff_at`, and stable `game_key` columns; team names, spreads,
and CFP flags are optional so the known bowl order can be loaded before teams
and lines are confirmed. Commissioners enter the sponsor-free display name
they want players to see. Imports are idempotent by `game_key`, update kickoff
and order without changing NFL picks, and are locked after launch. Nobody, the
Commissioner included, sees the Bowl Pool or saves to it before launch, and the
Commissioner's seat closes at the first kickoff like everyone's (owner,
2026-12-16). The NCAA Bowls tab is always there for everyone; before launch its
page says when the Bowl Pool opens. The standings card expands responsively for
any number of opted-in players after launch.
