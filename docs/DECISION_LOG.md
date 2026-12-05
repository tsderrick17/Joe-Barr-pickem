# Durable decision log

This log records project rules that future changes must not casually reverse.
Entries preserve the original reasoning; a later change marks an older detail
as superseded and records the current contract rather than rewriting history.

## Where older decisions are

This file holds the most recent entries, newest first (about the last two weeks).
Older entries are archived unchanged, with the same standing, and are found
with a text search (for example `grep -rn "Survivor" docs/decisions`):

| Archive | Entries |
| --- | --- |
| [2026-11-late.md](decisions/2026-11-late.md) | 2026-11-15 to 2026-11-30 |
| [2026-11-early.md](decisions/2026-11-early.md) | 2026-11-01 to 2026-11-14 |
| [2026-10-late.md](decisions/2026-10-late.md) | 2026-10-05 to 2026-10-31 |
| [2026-10-early.md](decisions/2026-10-early.md) | 2026-10-01 to about 2026-10-06, plus the undated polish entries appended after them |
| [2026-Q3.md](decisions/2026-Q3.md) | 2026-08-09 to 2026-09-29 (including REF-001 to REF-034) |

Add new entries at the top of this file. When it passes about 60 KB, move
everything older than about two weeks into a new file under `docs/decisions/`
and add a row above. (It is read at the start of every change, so short is cheaper.)

## 2026-12-05 - Receipt chips keep one left-rail colour; the unused draft and sealed rails are removed

- Owner decision: every picked chip on the Pick'em receipt keeps the one raspberry left rail (`--selection-chip-rail`),
  saved or not, as it has looked for months. Locked chips already differ by their paper, edge and shadow.
- The draft and sealed rail colours (`--receipt-chip-draft-rail`, `--receipt-sealed-rail`, day and night) were always
  overridden by that rule, so they and the two rules that used them are deleted. Unchanged on screen.

## 2026-12-05 - Stylesheet leftovers, second pass (the Bowl Pool's styles), unchanged on screen

- Done now rather than after Dec 7 (owner: "Can't we just tackle them now?"): every change below leaves each page
  pixel-identical, so it is safe before the Bowl Pool opens. The screenshot set is the proof; no picture changed.
- Repeated rules: 19 to 0. Each pair was checked first, element by element, that no rule in between sets a moved
  property on the same element. Where an earlier value was always overridden by a later one it is deleted, not moved:
  the phone metric height (2.45rem, beaten by 1.9rem), the phone stub's left padding (.5rem, beaten by .45rem), the
  phone `hyphens: auto` on bowl names (beaten by `none`), the flap halves' `scaleY` transforms (beaten by the
  `rotateX` rule) and a phone `min-width: 0` the base rule already set. The layout sizes kept on their own
  `:root` rules (`--standings-module-width`, `--pad-width`, `--rail-width`, `--section-glide`) moved into `00-tokens.css`.
- `!important`: 5 to 0. The Bowl Card's bowl-name and team colours and its player-row rule were only up against
  Tailwind utilities (which sit in a lower layer) and lower-specificity rules, so the flag did nothing.
- Hard-coded colours: 41 to 0. The Bowl palette (day roles and the night palette) moved as it was into
  `00-tokens.css`, after the existing tokens, so it still wins in the same order; four one-off colours became fixed
  tokens (`--bowl-pick-hover-paper`, `--bowl-count-tile-bg`, `--bowl-game-cell-top/-bottom`). Night rules stay at 6.
- The clubhouse Bowl sheet's game cells carry `club-bowl-sheet-game` (as the header cells already did), so the
  swipe stop picks them and the tiebreaker by class instead of `td:nth-child(n+3)`. Index selectors: 1 to 0.
- Budget lowered to match: repeated rules 0, `!important` 0, hex colours 0, index selectors 0, shared selectors 43.

## 2026-12-05 - Stylesheet leftovers, first pass (everything outside the Bowl Pool's styles), unchanged on screen

- Two repeated rules merged (`.slate-receipt-pool > em`, `.pickem-ledger-pick`), each checked first that no rule in between
  sets the moved properties; a selector listed twice in one group (`.my-ticket-brand p`) listed once.
- Three `!important` replaced by specificity with the same result: the Pad's wins column padding
  (`.pickem-ledger-row .pickem-ledger-wins`, and the dense playoff one) and the receipt chip's left rail
  (`.selection-chip.slate-receipt-selection-chip`). The rail keeps its one colour on every chip, as before: the
  receipt's own draft and sealed rail tokens are still overridden (raised with the owner, not changed here).
- Every hard-coded colour outside the token file and the Bowl Pool's styles (61) is now a named token in
  `00-tokens.css`, under "Fixed colours", with the same value; nothing redefines them at night, so night is unchanged too.
- The Grading dashboard's old rules (`[aria-labelledby="grading-dashboard-title"]`, 28 lines, nine of them picking
  table columns by position) matched nothing since the Control Desk redesign (#922) and are deleted.
- The Slate row's team cells are picked by a class (`slate-team-side--left/--right`) instead of their place in the row,
  at the same specificity; the receipt's three printing dots are staggered with `i + i` instead of `:nth-child`.
- `scripts/css-report.mjs` now also counts `repeatedRules`: selectors with two or more rules of their own. The rest of
  `duplicateSelectors` is a shared group rule plus the selector's own rule, which is intended and stays.
- Budget after: duplicateSelectors 57 -> 54, repeatedRules 19, important 8 -> 5, hexColors 102 -> 41,
  indexSelectors 16 -> 1, nightRules 6 (stay). What is left is all in the Bowl Pool's styles (60-bowl-pool.css,
  30-bowl-card.css, the Bowl receipt rules and the Bowl ticket sheet), done after Dec 7.
- No screenshot baseline changed.

## 2026-12-05 - Large files split by concern, third set: reminder emails, Bowl ticket (pure moves before Dec 7)

- `src/lib/email-reminders.ts` (34 KB) keeps sending (the delivery record, retries, phone mirror, test send).
  What an email says moved to `email-reminder-message.ts` (also the `Reminder` type), who it goes to to
  `email-reminder-recipients.ts`, and its pictures to `email-artwork-urls.ts`. `messageHtml` and
  `bowlLastCallRecipients` are still exported from `email-reminders.ts`, so no caller changed.
- `src/components/bowl-ticket.tsx` (32 KB) keeps the ticket; the Standings sheet moved to `bowl-ticket-sheet.tsx`
  and the pennants and season gauge to `bowl-ticket-marks.tsx`.
- Bowl Pool and reminder code must not change behaviour before Dec 7, so these are pure moves: every code line is
  unchanged (a sorted-line comparison shows only import lines and the new file comments). The email tests and the
  Bowl ticket's screenshot states pass with no baseline updated. `sync-bowl-pool.ts` waits until after Dec 7.

## 2026-12-04 - Large files split by concern, second set: Pad skin art, clubhouse room, Season Snapshot

- `src/components/pad-skin-art.tsx` (28 KB) is now a folder by holiday: `pad-skin-art/shared.tsx` (one-decimal
  numbers, gradient ids, gradient and glow), `christmas.tsx`, `halloween.tsx` and `thanksgiving.tsx`.
- `src/components/clubhouse/room-scene.tsx` (31 KB) keeps the room (spots, lamps, bottles, day/night, the stage);
  what is drawn on its screens (the Big Board, the spreads board, the chalk sketch, the perspective fit) moved to
  `clubhouse/room-boards.tsx`, which also owns the `RoomFeed` type.
- `src/components/season-snapshot.tsx` (35 KB) keeps loading, the switches and the key; the chart itself moved to
  `season-snapshot-plot.tsx`.
- Every line of code is unchanged in all three (a sorted-line comparison shows only the new file comments); only
  imports and exports moved. The existing screenshot states for the holiday skins, the clubhouse room and the
  Season Snapshot are the proof that nothing a player sees changed: no baseline was updated.

## 2026-12-04 - Large files split by concern, first pair: Workshop pieces, Grading dashboard

- `src/components/workshop-pieces.tsx` (35 KB) is now three files: `workshop/settings.ts` (every knob, choice,
  sample value, live value and the saved-copy rules), `workshop/controls.tsx` (the settings-panel controls and the
  pull-to-refresh demo) and `workshop-pieces.tsx` (the pieces themselves). Every line of code is unchanged; only
  imports and exports moved.
- The Grading dashboard route's arithmetic (game state, settling minutes, the score-polling ladder) moved to
  `src/lib/grading-dashboard-figures.ts`, which reads nothing. The route keeps the reads and the answer. Its
  whole answer and every database read were compared before and after on a three-week fixture: identical.
- `test/grading-dashboard-figures.test.mjs` runs the moved figures (5 deliberate breaks, all caught). Settling
  minutes are counted from each game's own kickoff, as before.
- Commissioner-only pages; nothing a player sees changes.

## 2026-12-04 - Tests run the code instead of reading it, sixth slice: route guards, Slate privacy, co-champions, probe caching

- `test/automation-route-guards.test.mjs` runs all seven scheduled routes and the four Commissioner recovery controls: no work without the automation secret (an unset secret is a 500, never an open door), only the Commissioner may run a recovery, and every one runs under its own job's shared lease.
- `test/slate-read-path.test.mjs` now runs the real Slate read over the shared fake pool in every scenario: no pool-wide upkeep while a player waits, the visit recorded only after answering, other players' picks on games still to come neither shown nor read, and Survivor never read in a playoff round.
- `test/survivor-co-champions.test.mjs`: the Standings, the Survivor page and the weekly recap all name both co-champions (and a Pick'em title is not mistaken for a Survivor one). The fake-pool route harness can now also run `/api/survivor`.
- `test/featured-reveal-rule.test.mjs`: the featured-game reveal's send check and its saved receipt both use the email plan's featured rule; a plain Sunday 1 PM game neither triggers it nor shows its picks.
- `test/survivor-save-body.test.mjs`: a missing, malformed or half-filled Survivor save is a 400 before the pick is touched.
- `test/pool-chat-deleted-visibility.test.mjs` and `test/server-client-boundary.test.mjs` now run the Rail route (deleted notes hidden for the Commissioner too) and load the server client through Next's client-side guard (it throws).
- Health probes: each cached probe's exact window is checked on its real answer (automation 20 minutes, Bowl Pool, settlement 1 hour, backup 6 hours, workers 10 minutes) in `test/health-probe-cache.test.mjs` and the existing route tests. The app manifest's icons are read from the running manifest.
- Kept as text on purpose: architecture rules across many files (every admin route uses the Commissioner check, no bare `request.json()`, typed database clients, no old access helpers, `finishSyncRun`), the CI workflow and doc checks, and the Bowl sync's read-error rule until after Dec 7.
- Checked by breaking the code 24 times; all 24 were caught.
- Measured on this branch: 38 -> 34 files and 223 -> 189 checks that read code as text; the rest are migrations, workflows, docs and the rules kept above.

## 2026-12-04 - Tests run the code instead of reading it, fifth slice: worker health, reminder runs, Bowl stages, recap audience

- `test/critical-worker-health-check.test.mjs` runs the worker check: a passed lock time is work only while the game has no official line, score work is due 195 minutes after kickoff unless its next check is still ahead, a reminder due in the last day is work, and only the week in play's scheduled or live games are read.
- `test/final-overdue.test.mjs` now shows old records counted by when each was made (a run by its start, a reminder receipt by its delivery attempt, 180 days back) and the 20,000 warning.
- `test/reminder-worker-run.test.mjs` runs the reminder worker: a run stopped mid-delivery or mid-readiness still finishes that reminder and hands the rest back; a stopped run never reads the next reminder's readiness; a Pick Due with no one left ends suppressed. Replaces `pick-due-empty-audience.test.mjs` (the delivery side was already run in `email-delivery-plan.test.mjs`).
- `test/bowl-espn-final-and-cancellation.test.mjs` runs the Bowl sync with every provider on: it stops to check its deadline before each of its eight stages, and cancelling the run drops every ESPN, odds and score-backup request. Test-only; no Bowl code changed.
- `test/playoff-recap-audience.test.mjs`: a playoff day recap goes to weekly-recap or playoff-recap subscribers, never to someone who chose neither.
- `test/dashboard-bundle.test.mjs`: the picks and Survivor routes never load the pool-wide upkeep jobs (the score worker does, as a control), and the Commissioner reminders route has no POST.
- The Sentry recorder coming from the one SDK was already run in `sentry-setup.test.mjs`; its text check is gone.
- Checked by breaking the code 21 times; 20 were caught. The miss added a second deadline check just before a reminder's readiness, which changes nothing a player or the Commissioner sees.
- Measured on this branch: 42 -> 38 files and 251 -> 223 checks that read code as text.

## 2026-12-04 - Tests run the code instead of reading it, fourth slice: the watchdog's alerts, the server key, line locks, run receipts

- `test/watchdog-run.test.mjs` now runs the watchdog's incidents: a new incident is opened, its attempt time saved, and only then sent; if the attempt time cannot be saved the alert is not sent (an unrecorded send would repeat every run), and a refused refresh or close is counted and raised without stopping the other incidents or the run.
- `test/season-snapshot-route.test.mjs`: the Season Snapshot route reads nothing until sign-in passes, answers a refused sign-in with its own status, and asks for the chart with the signed-in player's own Commissioner flag.
- `test/server-credential.test.mjs` loads the server client under each set of keys: the managed service-role key wins whenever it is set, the older secret key is a named fallback, and with neither the client refuses to load. `test/launch-preflight-run.test.mjs` shows the preflight failing on the fallback key and on a refused key.
- `test/line-lock-run.test.mjs` runs the line lock: every due line goes through the one atomic database function (nothing written to lines, history or the audit log directly), a refused save stops the run and is recorded as failed, and a PK line names the home team.
- `test/sync-run-outcome.test.mjs`: a run's receipt is tried twice, then logged and answered with false, never thrown.
- The score worker grading through `finalize_games_atomically` and `recover_pending_ats_grades` (never writing a pick itself) is in `test/score-tier-worker.test.mjs`; the Bowl sync grading through `grade_bowl_pool_final_picks` in the season the bowls belong to (also in January) in `test/bowl-espn-final-and-cancellation.test.mjs`; every automation job's deadline ending inside its lease in `test/automation-lease-retry.test.mjs`; five-minute reminder delivery never loading the schedule makers in `test/dashboard-bundle.test.mjs` (on the import graph).
- Kept as text on purpose: the cross-file rule that every automation job records its outcome through `finishSyncRun` (`test/architecture-rules.test.mjs`), and the migration checks.
- Checked by breaking the code 23 times; 22 were caught. The miss replaced the season year in the Bowl schedule upsert, a path the grading test does not run; replacing it everywhere was caught. Test-only change: no app code, so the Bowl Pool's Dec 7 opening is untouched.
- Measured on this branch: 43 -> 42 files and 305 -> 251 checks that read code as text.

## 2026-12-04 - Tests run the code instead of reading it, third slice: health checks, PIN passwords, the score worker, the Bowl recap

- `test/settlement-health-route.test.mjs` runs the settlement health check: it reads only games six hours or more past kickoff that are still not final, postponed, cancelled or no contest; a monitor sees only "ok" or "unavailable", never cached when unavailable, and a failed read is kept for the Commissioner.
- `test/backup-health-route.test.mjs` runs the encrypted-backup health check with GitHub replaced: it reads the backup workflow's latest run, and an expired or missing token falls back to an anonymous read instead of a false outage.
- `test/bowl-schedule-route.test.mjs`: the Commissioner's Bowl schedule read defaults to the season on the calendar (January belongs to the season that started in August), never a fixed year.
- `test/player-credentials-routes.test.mjs`: signing in, adding a player and hardening existing sign-ins all use the hardened password (never one built from the PIN), and the hardening receipt never carries a PIN or the server secret. The list's last-active time is checked in `test/player-presence.test.mjs`.
- `test/bowl-recap-snapshot.test.mjs` builds the Bowl emails' pictures for real: the official-lines email shows only locked lines; the daily recap reads players by columns that exist (a scripted database refuses unknown ones, as the real one does), sorts by wins, and names only new eliminations. `test/bowl-health-launch.test.mjs` adds Bowl health counting only locked lines.
- `test/slate-game-status.test.mjs` renders the real Slate row: a game called off (no contest, postponed, cancelled) says so and never shows LIVE.
- `test/score-tier-worker.test.mjs` adds: a rejected provider call records the failed run with what it cost; a run stopped by its own deadline pushes no game back; one paid response settles every due game it shows final, even one whose own timer had not come up; a playoff game puts the worker on its playoff cadence. `test/score-routes-cooldown.test.mjs`: only the Commissioner's score check skips the cooldown.
- `test/dashboard-bundle.test.mjs` walks the grading dashboard's and operations map's whole import graph: they read the watchdog status and load none of the watchdog run, the reminder worker or the image renderer. `test/grading-dashboard-reads.test.mjs` runs the grading route: the chosen week's games are read once and their lines are looked up from that read.
- Kept as text checks on purpose: workflow, migration, script and `vercel.json` checks (configuration, not code), and the architecture rules (typed database clients, no hand-written status lists, no old access helpers).
- 55 breaks made on purpose in the code under test, all caught. Measured on the branch: 49 -> 43 test files that read source, 359 -> 305 text checks. Only tests changed; no app code.

## 2026-12-04 - Tests run the code instead of reading it, second slice: the Bowl page, Bowl emails, reveal receipts, sign-in

- `test/bowl-pool-route-picks.test.mjs` runs the Bowl Pool page's real GET and POST over a scripted database: a pick on a game still to come shows only as a marker (never the team), and only to the player who made it or the Commissioner; standings are most wins, then the guess closest to the championship total; the Commissioner's picks on a game with no teams yet are saved apart from team picks and come back to them; only the Commissioner may pick a side, and only on such a game.
- `test/bowl-email-delivery.test.mjs` sends Bowl emails through the real delivery code: this season's active entries with emails on, and for a pick reminder only those still missing a pick; the recap and lines emails freeze their picture first.
- `test/score-workers-separate.test.mjs` loads the NFL score worker and records every module it pulls in: the Bowl sync is never one of them.
- `test/playoff-email-policy.test.mjs` now builds the playoff and featured-game reveal receipts for real: each shows only the kickoff its email was scheduled for, even when sent after a later game started; a player with no pick on a playoff game shows "NO PICK — LOSS".
- Sign-in: a request goes out with the renewed token when the session is about to expire, a read retries once after a passing outage (auth-session test); the Commissioner gate rides out a passing profile-read failure and turns away an ordinary player (authenticate-active-player test).
- Existing tests tightened: the Bowl line-lock fake now applies the "only if still unlocked" guard only when the code asks for it, so a lost race is really tested; the Bowl readiness page treats teams not yet known as setup before the first bowl and as a problem after it.
- The matching source-text checks are gone from bowl-rules, bowl-pool-foundation, authenticated-request and fail-loud-reads. Text checks of SQL migrations stay (the migration is the thing tested). The fail-loud-reads rule that every Bowl sync read checks its error stays for now as a code rule. Every new test was checked by breaking the code it guards (34 breaks, all caught). Tests only: no app code changed.
## 2026-12-04 - Tests run the code instead of reading it, first slice: Sentry, email rules, the watchdog, health checks

- Seven test files that checked how source code was written now run the code and check what it does. Text checks: 443 in 58 files before, 390 in 51 after (the running count is kept in the cleanup tracker).
- `test/sentry-setup.test.mjs` loads the real browser, server, edge and build Sentry setups with a recording stand-in for Sentry: 5% of traces, recording only around an error, every event through the privacy filter, every data category off, the recorder loaded only once the page is idle, the build dropping the unused recorder parts. Replaces `sentry-observability` and `sentry-privacy`.
- `test/email-rules.test.mjs` runs the automatic email plan (only missing emails inserted, never an upsert, a race is a quiet no-op), renders every artwork email (one versioned image address per message and kind, full width up to 560 px), delivers through a scripted Brevo (PickemJB as sender, the Notifications footer) and reads the profile's sender address.
- `test/watchdog-run.test.mjs` runs the real watchdog with each thing it calls recorded: its run and pulse before any diagnostic, a fresh health read after a recovery, the daily configuration check's results handed to the alerts, the Week 1 note recorded before it is sent.
- `test/health-and-preflight-wiring.test.mjs` runs `/api/health` (both keys, in parallel, opaque on failure), `/api/health/automation` (200 or 503, nothing about the run) and the opening-week checklist (the live launch preflight runs once; a failure is reported).
- Each new test was checked by breaking the real code on purpose (19 breakages, all caught). Workflow and script wiring (`isolated-integration.yml`, `season-drill.mjs`, `package.json`) stays a configuration-text check, moved into `isolated-workflow-config.test.mjs`.

## 2026-12-04 - Commissioner runbook's Game day and Odds credits match the pages; View states sorted by area

- The runbook's "Grading control center" described the Commissioner Desk's old cards (Today tab, Participant impact, Release readiness, Provider efficiency, Period comparison, Game inspector, Copy snapshot, Explore slider, Month to date / Daily spend), none of which exist now. It now walks Game day top to bottom (the map, This week, Games, At a glance, Score corrections, Schedule changes, Fix a game, Checks and manual runs), says where the log went (Health: Workers, Lately, Incidents), gives the dashboard's real refresh (every minute when live, an issue is open or a kickoff is within 15 minutes, otherwise every 15 minutes), and describes the three Odds credits charts as they are. "Fix something" becomes **Fix a game**, the name on screen.
- `docs/VIEW_STATES.md`: the "Account pages" table had grown to hold the clubhouse, the Lab and the phone app, and two blank lines inside it stopped the later rows rendering as a table. They are now sections of their own (Account pages, The clubhouse, Workshop Lab, The app on a phone), and the clubhouse's single 6 KB row is a bulleted list. Every row's words are kept.

## 2026-12-04 - Documentation audit: figures, Commissioner names and a map of the Commissioner area

- Every path, link, script and identifier the docs name was checked against the code; all resolve. What had drifted was content, now corrected to match the code:
  - final-score eligibility starts 175 minutes after kickoff (the reference said two hours fifty);
  - score checking slows from 450 credits used (the runbook said 440; changed in #857);
  - the watchdog runs every fifteen minutes (a code comment said five);
  - the monthly checklist named a "critical workers" UptimeRobot monitor that does not exist (there are twelve; the aggregate `/api/health/workers` is checked by the deployment smoke gate);
  - the Bowl worker section now says an ESPN outage lets the later stages run, and that the CollegeFootballData.com backup request is cancellable too;
  - the README's outside-services table adds CollegeFootballData.com and Web Push.
- Runbooks used Commissioner panel names from before the Wheel. They now use the spoke names on screen: Automation Health -> **Health**, Connected Systems -> **Odds credits**, Season Readiness -> **Season** (Season readiness checks), Email center and Reminders view -> **Messages**, the Grading page -> the grading dashboard on **Game day**, and Launch preflight under Game day -> Checks and manual runs.
- `docs/VIEW_STATES.md` lists the four browser checks that take no pictures (header shift, polling cadence, cache rules, stuck links), and "Refreshing baselines" moves to the end, after every view.
- `docs/reference/commissioner.md` opens with "Where things are": each spoke, its address and what is on it, plus the old-name-to-new list, so a name in an older note can be found on screen. Decision-log archives keep the old names as written.

## 2026-12-04 - OPERATIONS.md is an index plus six procedure files

- Like the project reference, `docs/OPERATIONS.md` (52 KB, still titled with the pool's old "Lead Pipe Locks" name) is now a short index and `docs/operations/` holds the procedures by task: backups and smoke, accounts and keys, score checking, the season and playoffs, the watchdog and releases, the Bowl Pool. Text moved verbatim; the SOP index, the Commissioner runbook, AGENTS.md and the bowl-logos comment link straight to the file (and section) they mean. The docs test reads the index and the six files together.
## 2026-12-04 - The owner's standing design rules are written where an agent reads them

- `docs/visual-design-system.md` had drifted: most of the tokens it named (`--pool-ink`, `--pool-space-1`, `--pool-radius-sm`, `--pool-control-height` and others) do not exist or are unused, and it called the Bowl Pool gold/brown when it is navy and gold. It now lists the real looks by area with their stylesheet files and token families, how day and night work, the class-name prefixes, and the owner's standing rules that until now lived only in decision-log entries: plain and tidy for everyone, nothing may influence a pick, playoffs first, no font changes unless asked, pop-ups with no X (they slide closed), less copy up front on Commissioner controls, a state is never colour alone, the control desk (not cream cards) for Commissioner pages.
- `AGENTS.md` gains the two rules that bind every change (nothing may influence a pick; every change works in the playoff rounds) and points at the visual system before any visible change.

## 2026-12-04 - The isolated database run prints its size and open sessions first

- Two integration tests time out now and then on database calls (`ensure_survivor_entries` in database-integrity, `ensure_annual_season_rollover` in season-phase), always on the shared isolated database, never reproducibly. Before the tests, the run now prints the largest tables (rows, dead rows, size), the database size, the seasons on file, any session still busy or idle in a transaction, and any lock being waited on. Read-only, and the step never fails the run.
- Next time one of those tests times out, read this step in the same run first: piled-up rows point at a cleanup, a leftover session from a cancelled run points at ending stray sessions before the tests.

## 2026-12-04 - The project reference is an index plus twelve topic files

- `docs/PROJECT_REFERENCE.md` had grown to 97 KB, read in full before every change, and had drifted out of order: phone notifications, haptics, the clubhouse, the Commissioner area, the autopilot checks and Add to Home Screen had all been appended under "NCAA Bowl Pool". It is now a 5 KB index (product, topic table, terminology, sources of truth, maintenance contract) and `docs/reference/` holds twelve topic files, each saying when to read it. A change reads the index and only the files it touches.
- Text moved verbatim; only headings were added, and the misfiled paragraphs went to their topic (`notifications.md`, `automation.md`, `commissioner.md`, `pages-and-ui.md`, `architecture.md`). Accuracy passes on each topic file follow separately.
- Supersedes the maintenance contract's "this project reference": a rule change updates the topic file that covers it, and a new topic gets its own file and a row in the index. The documentation tests read the index and the topic files together (`test/helpers/project-reference.mjs`).

## 2026-12-04 - Stylesheet leftovers: repeated rules merged, colours named, nothing on screen changes

- 18 rules that repeated a selector in the same file (and the same screen-width block) are merged into one, so each piece's look is written in one place. A merge happens only where it cannot change what wins: no rule between the two copies sets the same kind of property at the same specificity, no `!important` is involved, and a shorthand counts as setting its parts (`inset` and `top`, `font` and `line-height`, `gap` and `row-gap`). The comment written directly over a moved copy moves with it.
- 6 hard-coded colours become the token they already equal (`#fff` -> `--gray-100` and `#000` -> `--gray-00` in masks and two clubhouse pieces, `#8fd8cc` -> `--official-on-navy`), only where the token is defined once and never changed for night mode or anywhere else.
- Budgets lowered to the new counts: duplicate selectors 80 -> 57, hex colours 107 -> 102, position selectors 17 -> 16.
- Left on purpose: the remaining "duplicates" are a shared rule for a group (`.a, .b { ... }`) followed by each member's own rule, or a later file adapting a shared piece (the Bowl receipt over the Pick'em receipt), which is the intended order; the remaining hex colours are palette definitions (night values, holiday skins, the Bowl palette) or single shades; the 8 `!important` each beat a more specific table-cell rule, and removing them means raising specificity elsewhere for no visible gain. Pixel-identical by the visual checks, which pass without re-recording.

## 2026-12-04 - The two largest files are split, unchanged

- Part of revisiting the put-off cleanup. The Slate page (`src/app/board/page.tsx`, 703 lines) keeps its state and its taps; its reads, clock and kickoff refresh move to `use-slate-board.ts`, Submit to `use-slate-save.ts`, and the day-by-day game list to `components/slate-day-list.tsx`. The page is now 396 lines.
- `weekly-recap.ts` (700 lines) keeps the weekly and playoff-day recaps; the Slate emails' snapshots move to `slate-snapshots.ts`, the reveal receipts to `reveal-snapshots.ts`, and the two Eastern time labels they share to `email-time-labels.ts`.
- The code moves as it was: same reads, same order, same answers. The only edits are the imports, `dispatch` named in two effects' lists (it never changes, so they run as before), and two source-reading tests pointed at the file their code now lives in.
## 2026-12-04 - The clubhouse's Bowl read is typed; no `any` is left in src

- The clubhouse Bowl ticket and the room kept the Bowl Pool's read as `any` (five escapes in `components/clubhouse/popups.tsx` and `app/clubhouse/page.tsx`), because it had no TypeScript contract. `bowl-ticket-view.js` now names that read (`BowlRead`, from the type-checking batches), so they use it. Type notes only: nothing runs differently.
## 2026-12-04 - Type-checking, third batch: the operations code

- Third of three batches bringing src/lib's plain-JavaScript files under `tsconfig.policy.json`: the email plan, Season and opening-week readiness, the reminder rules, ESPN status and score corrections, the full-schedule import, the watchdog's rules and heartbeats, and the Bowl schedule, email, integrity and backup-score helpers, 28 files in all. With the first two batches, that is every file in src/lib, so the list is now `src/lib/**/*.js`: a new file is checked from its first commit.
- Type notes only. Before the Bowl Pool opens on Dec 7, no bowl or reminder rule changes; two spots that TypeScript could not follow get an equivalent form (`if (key && url)` in the read cache, where `key` already implies `url`; a cast on `reminderReadiness.detail`).
- The watchdog's configuration checks carry an optional `detail`, which the alert already printed; its type now says so.

## 2026-12-04 - Type-checking, second batch: the clubhouse, Big Board and Lab

- Second of three batches bringing src/lib's plain-JavaScript files under `tsconfig.policy.json` (see the first, charts and stats). This one: the Big Board and both tickets (`board-view`, `clubhouse-ticket`, `bowl-ticket-view`), the room's feed, the chalkboard's Bowl chart, the Commissioner's wheel, the Workshop board and the Lab's samples, 30 files in all.
- JSDoc notes only, plus guards that return what the code already returned. The Bowl Pool's read has no TypeScript contract, so `bowl-ticket-view.js` names the parts of it the clubhouse uses (`BowlRead`) and the chalkboard and room feed share that.
- `team-logo-scale.js` is generated: its note is added in `scripts/measure-team-logos.mjs`, so a re-run keeps it.
- A doc comment for the room's Bowl ticker had drifted above the plate's function; it is back on `bowlTickerGames`.

## 2026-12-04 - Plain-JavaScript code gets type-checked, charts and stats first

- The owner asked to revisit the cleanup work that had been put off. The largest item: 135 plain-JavaScript files in src/lib, and only 22 of them type-checked (`tsconfig.policy.json`). Checking all of them showed 971 errors in 75 files, nearly all missing type notes. They are brought under the check in three batches: charts and stats (this change), the clubhouse and Lab, then operations. Once all are in, the list becomes `src/lib/**/*.js`, so every new file is checked from the start.
- This batch: the chart arithmetic, the Season Snapshot, group and all-time stats, the trophy table's sorting, the credit forecast, the polling tiers and the files they import. Type notes only, in JSDoc, plus the few guards the checker asked for, all of which return what the code already returned.
- The check found one real bug. When score checks are paused for low credits, the Commissioner's recovery run still checks every due game, but on finding a final it asked the paused tier for the game's place on its list of check times. A paused tier has no list, so the run crashed after the games were graded and before it was recorded. Now a final found while paused is placed on Normal's list; its ladder name (`:paused`) keeps it off the rung chart as before. Test: test/score-tier-worker.test.mjs.
- Also found: the trophy table's row type named `streaks` twice with two different shapes; it is now one shape.

## 2026-12-04 - Health checks answer within 20 seconds and leave a record

- The owner's UptimeRobot email: "PickemJB reminder workers" timed out from three US locations, 02:34-02:41 Pacific on Dec 4 (10:34-10:41 UTC), then recovered by itself. No deploy, GitHub job, Vercel or Supabase incident lines up, and Vercel's Hobby log keeps one hour, so the cause could not be found afterwards.
- What it showed: no health check had a time limit, so a stalled database read just waits; UptimeRobot records only "Connection Timeout", and the function could sit for minutes.
- Now every probe runs under one 20-second limit (`health-probe-limit.ts`, inside UptimeRobot's 30) and answers 503 if it is still waiting; each route also stops at 25 seconds (`maxDuration`). A failed or timed-out probe, and one slower than 5 seconds, is saved to `operational_warnings` (Commissioner → Automation, "Health checks") and sent to Sentry. A warning's own save now waits at most 3 seconds, so a database that does not answer cannot hold up the Sentry report.
- A timeout is a 503 at once, not held by the ten-minute worker debounce: the probe could not read its own state, and the debounce only applies to an unhealthy reading.

## 2026-12-04 - The Survivor practice ticket gets the Big Board under it

- The owner is out of this season's Survivor, so the real Big Board shows them OUT and they cannot see the Survivor column go through a week. Under the practice ticket (Workshop -> Lab -> Survivor practice) is now this week's real Big Board with the practice team in their own Survivor cell: PICK while a team is owed, the team's logo before kickoff and while live, lit green or red once its game is final (straight up). Everyone else's row is the pool's own; nothing is saved or shown to anyone else (`practiceBoard`, src/lib/survivor-practice.js).
- Checked in five states (no pick, before kickoff, live, won, lost) with a picture each and the cell checked in each; the rule in test/survivor-practice.test.mjs. The board is given the Lab stage's padding back so it is as wide as in the clubhouse (a six-letter name like CONNOR was clipped in the narrower Lab frame).
## 2026-12-04 - Bowl game days get a morning nudge

- The owner asked whether a missed bowl pick should default to the favorite. It stays a loss: against the spread, favorites cover about half the time, so a player who never picked would finish mid-pack and could beat players who picked every game. Instead, one more reminder layer (owner: "One extra daily reminder layer for bowls would be excellent").
- Each Bowl game day gets a 10 AM Eastern email and phone notification, "Bowl Pool picks today", naming the day's bowls. It goes only to active entrants missing a pick for at least one of the day's games still open. It is queued beside the lines-are-set email (8 AM, everyone) and each game's own reminder (3 hours before kickoff, those who have not picked it).
- A day whose first game kicks off by 1 PM Eastern gets no morning nudge: that game's own reminder already lands by 10 AM.
- It is a `bowl_pick_due` reminder keyed `bowl:<season>:morning:<day>` with all the day's games, so it needs no new category. A game's kickoff moving cancels it with the game's other reminders, and the next sweep queues it again for the day as it stands. Readiness and recipients now take several games: ready while any is open; a player is reminded when one open game has no pick from them (`entriesStillToPick`).
- Tests: the timing and wording, readiness, recipients, the scheduler, and the December-to-January season rehearsal (one nudge per later-starting day, at 10 AM, queued before it is due, rebuilt for the rescheduled game's new day).

## 2026-12-04 - Lab try-out: who can still catch the leader, as reach bars

- The owner asked for a way to see, in the playoffs, who is still alive and how far each player is from being out. Of three mocks they chose B, reach bars (owner: "B seems best to me"). It is a Lab try-out first, on sample players, and opens first on the shelf (Elimination).
- On the Big Board's green felt: a row a player, most wins first; a gold bar to their wins and a dashed reach for the picks still to play; one white line down every track at the leader's wins, labelled "N to tie". A reach that gets to the line can still tie, so the player is alive; one that falls short is out, grey with no reach. A key under it: Wins, Games left, Reach the line to stay alive.
- It is the playoffs' own rule (src/lib/playoff-math.js), measured from the start of each game day, so nobody drops out halfway through a slate. One scale for every game day, so stepping through the days shows the bars filling and the reaches shrinking. Static, always available; a stepper moves through the game days to Decided ("Earl wins").
- Rules checked in test/lab-elimination.test.mjs; pictures of three game days (phone and desktop by day, phone at night) and a behaviour test that the leader's bar ends on the line, every live reach gets to it and the out have none (lab.visual.spec.ts).

## 2026-12-03 - The rule book's contents read like a printed book's

- The Pool Constitution opened on a grid of five article boxes, two by two and one alone, with a wide gap between each numeral and its title (owner: "This organization looks terrible").
- The contents are now one column: each part in small capitals (PICK’EM, SURVIVOR, THE BOWL POOL) over its articles, a row each with the numeral beside the title and an arrow at the right, jumping to the article as before. No summary line under the titles (owner).
- Behaviour test: the three parts in order, five rows of one width.
## 2026-12-03 - Bowl day headings: the weekday once, on one line

- The Bowl ticket's day headings said the weekday twice: small on the calendar leaf (TUE) and spelled out beside it (Tuesday). Owner: "we're showing the day of the week twice ... a tad more space efficient"; picked A of two mock-ups.
- The leaf now holds the month and the date only, a little smaller; beside it the day spelled out once, and the game count at the right of the same line. Each heading is about 20px shorter.
- Behaviour test: the first heading names Tuesday once, no TUE, the count level with the day and at the right, the heading 52px tall at most.
## 2026-12-03 - Lamp light by night only, and done better

- Owner on the lamp light (#956): "looks ok ... the execution could be seriously improved", and it should only be there in dark mode. Of two mock-ups the owner turned down a lamp you can see ("I don't want a lamp there") and kept the refined light.
- By day: no lamp. The room behind an open sheet is plain dim, the sheet has its usual shadow, no glow.
- By night: the room much darker with its corners in deep shadow and a warm glow from above; the sheet's shadow deeper and its top edge catching the light; a warm pool of light on the top of the Big Board and the ticket, laid over in screen so the cells and their words lighten instead of fogging.
- All of it is tokens (`--lamp-room`, `--lamp-sheet-drop`, `--lamp-light`, `--lamp-rim`), plain in `:root` and lit in the night block, so the night-rule budget is unchanged.
## 2026-12-03 - The room ticket stays on the screen when pulled

- The room ticket (pull down to tuck, up to open, #954) followed the finger without limit, so it could be dragged clear off the bottom of the screen (owner).
- It now follows the finger for 72px (twice the 36px pull that tucks or opens it), then gives a quarter as much, at most 20px more. However far the finger goes it stays on the screen; letting go still tucks or opens it as before.
- Behaviour test: pulled 600px down it moves no more than 92px and its tab stays on the screen; pulled far up when tucked, the same.

## 2026-12-03 - Record a disruption: one week at a time

- Game day's "Record a disruption" listed every game left in the season in one long run of chips (owner: "I hate how all remaining games are just listed. Can we organize it by week?").
- It now shows one week at a time behind the ‹ Week › arrows the desk already uses (no drop-down or fold), the nearest week with a game to play first. Each game shows its day and time instead of the week. Changing week lets go of a game picked in another week, so a button never acts on a game out of sight.
- The Bowl Pool's own disruption list is unchanged.
## 2026-12-03 - The Commissioner dial stays at the bottom of the screen

- On a short page, or one still loading (Free limits' "Reading the accounts…"), the dial sat mid-screen right under the content (owner: "Make sure the navigation stays at the bottom"). It is sticky at the foot of the page (not fixed, for the iPhone home-screen app), so it stopped where the content did.
- The Commissioner shell is now a column whose page area stretches to fill the screen, so the dial's place is always the foot of the screen. Long pages are unchanged.
- Behaviour test: the dial's bottom edge is the screen's bottom edge while Free limits is still loading.

## 2026-12-03 - A redeploy of the same commit is no longer refused

- Redeploying production after adding `CFBD_API_KEY` failed: "A deployment with the user-configured deploymentId already exists". Each build's id was the commit alone (#710), so a second build of the same commit repeated it, and Vercel refuses a repeat.
- The id is now the first twelve of the commit, a dash, then the start of Vercel's own id for that deployment (`VERCEL_DEPLOYMENT_ID`, given at build time), 32 characters at most. Without a Vercel id it is the commit alone, as before. A phone on an old build is still told on its next tap.
- Adding or changing a secret in Vercel and pressing Redeploy now works without a code change.

## 2026-12-04 - Bowl scores: a second source (CollegeFootballData.com), and checked every five minutes

Owner (2026-12-03): worried about bowl grading ("I feel an API is very reliable"); asked whether college would grade slower than the NFL (it did: every 15 minutes against 5); picked CollegeFootballData.com as the backup (a free key; the owner signs up and adds it in Vercel).

- ESPN still says when a bowl is final. Its score is saved once CollegeFootballData has the same game final with the same score for each side. A disagreement is never graded: the game waits, the Commissioner is warned with both scores, and the overdue-final alert follows at six hours. A backup that is down or slow does not hold grading hostage: 30 minutes after ESPN's first final, ESPN's score is saved alone, with a warning. Without the key the backup is off and grading is as before.
- CollegeFootballData keeps ESPN's game ids, so the two are matched by id first, then by both schools on the same day; its field names are read in either spelling it has used.
- The Bowl worker is called every 5 minutes while a bowl has kicked off and is not yet final, as the NFL's scores are; about every 15 minutes on a bowl day before kickoff; about hourly the month before; daily otherwise (`bowl_sync_interval`, each step a little under its length so an early tick is not skipped). Extra Vercel CPU over a bowl season: a few minutes.
- Commissioner → Bowl Pool readiness checks the backup on last season's postseason: "Score backup not set up" (warning) until the key is in, "refused its key" (problem), or "The score backup answers (N of last season's postseason games final)".
- Considered and not taken: NCAA.com's own feed has no bowl games (only a third-party copy, missing some); The Odds API's NCAAF scores would spend the 500 monthly credits the NFL relies on.

## 2026-12-03 - Last season's bowls replayed through the Bowl worker and the database's grading

Owner (2026-12-03): "very worried about bowl game grading". The 2025 Bowl Pool was scored by hand, so this season is the first real one through the automatic path (ESPN's scoreboard, a game final only on ESPN's final status, then `grade_bowl_pool_final_picks`).

- ESPN's answer for the whole 2025 postseason is kept as a fixture (`test/fixtures/espn-bowls-2025.json`, public scores only): 53 games, 46 of them pool games (every FBS bowl and Playoff game; the FCS playoff and the Celebration Bowl are left out), two pool games in overtime ("Final/OT", "Final/4OT"; ESPN still calls them final).
- `test/bowl-replay-2025.test.mjs` hands that answer to the real worker (`syncBowlPool`) with the 46 games waiting: all 46 are saved final with ESPN's score for each side, never swapped, and grading follows in the same run.
- `test/integration/bowl-pool-replay-2025.test.mjs` replays the season on the isolated database: the 46 games with their real teams, made-up half-point lines (a few pick'ems), four players picking every game a different way, the real scores saved as the worker saves them; every grade and result receipt matches the spread worked out in the test, grading twice changes nothing, and the champion is the player with the most wins (the championship-total tiebreaker applied).

## 2026-12-03 - Lamp-lit clubhouse pop-ups; the send button counts the picks still owed

Owner (2026-12-03): "A for the lamp. Make the submitted change."

- Lamp-lit (mock A, soft lamp): one warm lamp hangs over an open clubhouse sheet. By night the room behind falls darker, its corners into shadow, with a pool of lamp light high over the sheet. On the Big Board, the ticket and every other sheet, the light lands on the top and fades down, and a soft warm glow sits around the sheet (an extra layer of the sheets' one shadow, so scrolling paints nothing new). By day the sheet gets the same lamp; the room behind is unchanged.
- The ticket's send button no longer says "Submitted ✓" while picks are still owed: it reads "2 of 4 in · 2 to pick" (a playoff round) or "1 of 2 in · 1 to pick" (a week), counted as the ticket bar counts what is owed (a game already kicked off is no longer owed; Survivor counts while you are still in it). Once all are in it says "Submitted ✓". Out of the race or forfeited, nothing is owed.

## 2026-12-03 - The room's ticket and its arrow tab are one piece you can pull

Owner (on an iPhone): "when I pull down on the ticket it separated from the minimize arrow slightly. They act disconnected."

- **Cause:** a press sank the ticket 1px while the tab stayed put, and a pull did nothing, so the two read as separate pieces.
- **Now:** the dock (tab and ticket) is one piece. A press sinks both together. A pull moves both with the finger: down past 36px and let go tucks the ticket away; up on a tucked ticket opens it. The phone ticks once as the pull passes that point, and anything shorter settles back. The other way gives a little and springs back. A pull never opens your ticket; a tap still does. The dock takes the gesture itself (`touch-action: none`), and its logos cannot be dragged off as pictures.
- **Test:** `clubhouse-ticket.visual.spec.ts`, "pulling the ticket moves it and its arrow tab as one".
## 2026-12-03 - Playoff dress rehearsal: every round, every screen, the recap wording

Owner: "dress rehearsal would be wonderful." Every screen, email and push was walked through the four playoff rounds (6, 4, 2 and 1 games), and the full-season drill was run on the isolated database.

- **Pictures kept:** sample data for the Divisional, Conference Championships and Super Bowl rounds (`slate-fixtures.mjs`, `standings-fixtures.mjs`), so the Slate, Standings and clubhouse suites show them from now on; `playoff-rehearsal.visual.spec.ts` checks every round at 360.
- **Fixed, the classic Slate from the Super Bowl on:** the week list grew to fit its longest name ("Conference Championships — Final") and pushed the All games / Pool action switch off a phone, so the page scrolled sideways. The list now gives way on a phone; the switch stays in full.
- **Fixed, the playoff recap's wording (email and push):** it said "The completed playoff round is final… Good luck in the next round." It goes out after every game day, so after Wild Card Saturday the round is not final, and after the Super Bowl there is no next round. It now reads "Today's playoff games are final, and the updated Pick'em race is ready to look over." The champion's congratulations and the day's eliminations stay as added lines. A wording the Commissioner saved in Messages still wins over this default.
- **Checked, no change:** playoff recap and reveal pictures at their real sizes (a day has at most three games; a reveal is one game), the playoff Slate email at 6/4/2/1 games, the clubhouse Big Board, ticket and strip in every round.
## 2026-12-03 - The ticket's switches, no "PICK’EM" title, the Bowl Pool title and its calendar days

Owner (2026-12-03): the ticket's Pick'em/Survivor and All games/Pool action switches should look better, take less room, be clearer and be satisfying to use; no "PICK’EM" label on the Big Board; the gold gradient "BOWL POOL" lettering looks cheap; the Bowl card should tell its calendar days apart better. Built from the recommended mock-ups (switch A, no label, title B, days A).

- The ticket's switches are one row at the right edge of the games: Pick'em | Survivor, one slider whose gold knob slides to the half tapped with a small overshoot and a haptic tick, each half showing its count (0/2, 0/1 or ✓); then Pool action, a small on/off toggle (one tap on, the same tap off, still kept on the player's profile). The row ends where the games end, with or without a scrollbar gutter. On a phone the words are a size smaller and the spade is left off so each half's name and count fit (a test holds it); on a desktop the slider is no wider than 340px. Reduced motion: no slide.
- The Big Board's sheet has no "PICK’EM" heading; its year and week still sit at the right, exactly where the ticket's do. The room's video board heads with the week alone ("WEEK 5", "WILD CARD", "CONFERENCE").
- The Bowl Pool title is ivory with a short gold rule under it, no gradient.
- Each Bowl day is headed by a small tear-off calendar leaf (the month on a red strip, the date large, the weekday under it), the day spelled out beside it with its count of games. Screen readers hear the day and date once.
- The Bowl ticket's own Picks/Sheet switch is unchanged.

## 2026-12-03 - The Commissioner's Survivor practice ticket

Owner: "I 100% want dummy survivor tickets each week acting as though i was still alive in the pool. just the ticket is fine. i just need to test it."

- **Where:** the Workshop Lab, last on the shelf (`?try=practice`); it never opens by itself, so the Lab's default try-out is unchanged.
- **What:** the real clubhouse ticket (`TicketForm` with a new `survivorOnly` switch: the Survivor half alone, every game shown, no Pick'em lines or switches) over this week's real games, read the clubhouse's way (`/api/home`, `/api/board`).
- **Rules:** Survivor's own, enforced in the database by `save_survivor_practice_pick`: a regular week, a team in one of that week's games, not yet kicked off; the week's earlier practice team can change only before it kicks off; each team once a season. Graded on screen by the real `gradeSurvivorPick` (straight up, a tie is a loss); a loss never puts the practice player out.
- **Kept apart:** a separate table, `survivor_practice_picks`, read by nothing but the Commissioner-only `/api/admin/survivor-practice`. No Survivor entry or pick is made, and the standings, Survivor table, emails, pushes and other players never see it (the isolated test checks no Survivor pick appears).
- **Recovery:** dropping the table and function removes the practice entirely; the pool never depended on it.

## 2026-12-03 - Past weeks (/archive) and the rehearsal (/preview) are removed; the classic pages stay after Aug 1

Audit items 7 and 8 (owner, 2026-12-03). The classic Standings, Slate and Bowl pages stay after the clubhouse opens to every player on
Aug 1 2027, as the fallback behind the light switch. Past weeks (`/archive`, a list of finished weeks that opened each on the Slate) and
the Commissioner's rehearsal (`/preview`, one made-up week walked through, from before the first real season) are deleted: nothing
linked to either, Standings and the Slate's week picker do the first, and the Workshop Lab does the second. Both addresses now go to
Standings (`next.config.ts` redirects). Their nine screenshots and the rehearsal walk-through test went with them.

## 2026-12-03 - The Season Snapshot and the pad skins split into smaller files

Audit item 6 (owner, 2026-12-03, "smart and efficient"). Pure moves, nothing on the site changes (the screenshots pass unchanged):
`season-snapshot.tsx` (730 lines) is now the chart and view (475), `season-snapshot-data.ts` (shapes, colour order, remembered
settings, loader) and `season-snapshot-motion.tsx` (glide, rail, drag, springing axis); `pad-skins.tsx` (712) puts the skins together
(309) from the drawn pieces in `pad-skin-art.tsx`. Two of the audit's four stay whole for now: the Slate page (`src/app/board/page.tsx`)
is one component whose parts share its state, so splitting it is a restructure, not a move; and `weekly-recap.ts` is still matched as
text by three tests. Each is split the next time it is changed for another reason.
## 2026-12-03 - The clubhouse's class names are `club-`, not `lab-`

Audit item 5 (owner, 2026-12-03). The clubhouse began as a Workshop Lab try-out and kept its `lab-` class names after it went live,
which made it hard to tell a live piece from a try-out. The 155 class names the clubhouse draws are now `club-` (1,335 uses across
styles, components and screenshot-test locators); the 40 used only by the Lab's try-outs (pad skins, horse race, Survivor table,
game states, the Lab's own stage and shelf) and the Lab's animation names stay `lab-`. No name clashed with an existing `club-` one.
Nothing on the site changes: the screenshots pass unchanged, without re-recording. AGENTS.md now states the convention.

## 2026-12-03 - Pull requests get their Linux screenshots and database types committed for them; the shared test database no longer blocks other branches

Audit items 1 and 2 (owner, 2026-12-03, "let's tackle those first 4"). Three pieces, all in GitHub Actions:

- `visual-baselines.yml` now commits what it records to the branch it ran on (`commit` input, on by default; never on `main`) and dispatches
  Quality and Isolated integration again, since a push by the workflow's own token starts no checks. Recording keeps read-only access;
  only the separate commit job, which runs none of the branch's code, can write.
- When a pull request's `src/lib/database.types.ts` does not match its migrations, the isolated run keeps the regenerated file and a
  separate `commit-types` job (same-repository pull requests only) commits it to the branch and dispatches the checks again.
- The isolated database is shared, so an open branch's new migration stayed recorded there and every other branch's `supabase db push`
  failed ("Remote migration versions not found"). Each run now puts an empty stand-in file for every such version in its own copy of
  `supabase/migrations` (never committed), so it applies only its own migrations. Reverting the other branch's history instead would
  re-run its migration, which is not repeatable. When a stand-in was needed the database also holds that branch's schema, so the types
  check is skipped for that run (a notice says so) and runs again on `main`.
## 2026-12-03 - Leftovers cleared: unused styles, needless exports, and the last tests that read page markup

Audit item 3 (owner, 2026-12-03). Nothing on the site changes.

- 179 style rules for 63 classes no page draws any more (mostly the Commissioner pages from before the control desk, the old
  Free limits rows, and the Lab's `lab-bowl-due`) are gone, with the comments that described them. `Meter` (an unused chart piece)
  and a stray screenshot-test line that hid the removed `cw-section` went with them.
- 115 `export` keywords on names no other file imports were dropped (the names stay, private to their file; `startErrorReplay`
  stays exported for `instrumentation-client.ts`). A name with no use at all was deleted.
- The nine tests that matched the text of a page or component now check behaviour: the email reveal image is drawn with and
  without a player who has no revealed pick and must come out identical; the Season page's turnover certificate, the Players page's
  connection message, the Notifications safe-sender note (only while email is on) and a Commissioner's placeholder Bowl pick coming
  back on its game are Playwright checks. Matches that only repeated what the email artwork render and baseline tests measure were dropped.

## 2026-12-03 - The page-scroll step of screenshot tests no longer waits on the page's clock

The Slate and Standings screenshots scroll the page once so lazy images start loading. The pauses ran inside the page, on the clock the test
installs, and on a busy runner one could stall for the whole minute (seen once on the Slate). `scrollThrough` (`test/visual/images-loaded.ts`)
now pauses on the test's side and stops after 200 steps whatever the page does.

## 2026-12-03 - Commissioner control desk 10: the Workshop

The last Commissioner page joins the control desk (owner, 2026-12-03: "finishing up the control desk"). The Showroom and the Lab sit on the
green felt: the Showroom/Lab tabs and the Lab's try-out chips are brass switches, the settings bar is a plate, and the shelves are a felt tray in
a brass bezel. The pieces on the shelves and in the try-outs keep the look players see. The Lab's Feel test, a tool rather than a piece, is on
the desk too (plates for its buttons, a brass-dashed pull box). The other try-outs were made for the page they will live on, so each sits
on that page's paper in a brass frame, as the Showroom's pieces do. Every Commissioner page is now on the desk.
## 2026-12-03 - Autopilot: NFL schedule changes get Keep as is

The last open autopilot item (owner, 2026-12-03: "finishing up ... automation"). An NFL schedule change the importer may not make by itself
was only a count on Health with no way to settle it, so one the Commissioner had already judged stayed red. Game day now lists each in words
with **Keep as is**: the saved game stands, it is audited, and the importer does not reopen it for the same provider schedule (a game going final
is not a change; a different provider value asks again). Approve was left out on purpose: moving a game between weeks or changing a locked
game is already done by Fix a game's audited tools, and the rule that the importer never does it silently stays.
## 2026-12-03 - Three flaky checks made steady

- Database checks: each integration test picked its season year at random and now and then hit a year an earlier run had left behind
  (`seasons_year_key`). `freshYear` in `test/integration/test-supabase.mjs` now picks a year the test database does not already have
  (and its neighbour, where a test makes two seasons); integration files run one at a time, so the year is still free when it is used.
- Screenshots: waiting for "every image loaded" could hang a whole minute on one stalled image request. `imagesLoaded`
  (`test/visual/images-loaded.ts`) waits, asks again for any image still loading, and if one never finishes fails naming it.
- The pop-up closing test reopened the rule book by changing only the #hash and reloading, which could race the closed sheet taking #rules
  off the address. It now waits for that, leaves the page and loads it fresh.

## 2026-12-02 - The clubhouse's new-message envelope is real

The red envelope on the clubhouse's Chat sign was drawn but never switched on. It now shows while someone else has posted in the pool chat
since the player last had the chat open (`players.chat_seen_at`, new; existing players start caught up), and comes off as soon as the chat is
opened. Only a chat actually on screen counts as read, so the clubhouse reading the chat ahead in the background never clears it. The check rides
along with the Standings read (`newChat`), one small indexed query run alongside the others, so the page makes no new request and waits no longer; the Standings read's request budget goes from 15 to 16 (19 to 20 in a playoff round).

## 2026-12-02 - The constitution, cut to five short articles

The owner rewrote the constitution in their own words: Pick'em is three articles (your picks, the lines, winning), Survivor one, the Bowl
Pool one (joining, picking, winning and lines folded together). The old Playoffs, When a game moves, Emails and reminders and Commissioner
articles are gone, along with the "Good to know" part. Nothing the site does changed; every clause still states a rule the site already keeps
(pushes and ties score nothing, Survivor co-champions on a shared last-week loss or several alive after the regular season, Bowl half points).
The article index shows its odd last article on one full-width row.

## 2026-12-02 - A tap picks the nearest Season Snapshot line

Owner (2026-12-02): on the clubhouse snapshot on a phone it took dozens of taps to hit one line. A tap now picks the line passing
nearest the finger, within 24px (`snapshotNearestLine`), the top one where lines share a path; tapping it again, or open chart, lets it
go. A press that moves (scrolling 6 Wk) is not a tap. The mouse still highlights by hovering, and touch no longer fakes a hover.

## 2026-12-02 - Autopilot 6: new logos arrive as a pull request ready to merge

Owner (2026-12-02, "the automatic logos would be great!"): the yearly logo refresh now records the Linux baselines on its branch, opens
the pull request itself and starts its required checks, instead of an issue. The owner approved turning on the repository setting
"Allow GitHub Actions to create and approve pull requests" for it (done 2026-12-02). Nothing goes live until the pull request is merged.
The other open question (a Keep as is tap for NFL schedule reviews) stays as it is: owner undecided, recommendation was to skip it.

## 2026-12-02 - The chalkboard sheet no longer slides sideways

Owner (2026-12-02, iPhone screenshot): the Season Snapshot chalkboard in the clubhouse could be dragged left and right. The chalk tray
under the board was centred with a 50% margin and a -50% shift, so its untransformed box reached about 200px past the sheet's right edge
and made the sheet scroll sideways. It is now centred by its margin alone (same place on screen), and that sheet never scrolls sideways.
A behaviour test checks All and 6 Wk at phone width.

## 2026-12-02 - Autopilot 5: score corrections as a one-tap decision

Owner (2026-12-02, "do autopilot things"): inventory item 5, "spot a changed final from the provider and put a one-tap apply correction in
front of you with old vs new score and who it changes. Never [applied on its own]." Replaces the 2026-11-01 decision that a wrong final has
no screen.

- The watchdog's 30-minute ESPN look also compares the last four days' finals with ESPN's (free; no odds credits). A different final must be
  seen twice, 10+ minutes apart, before the Commissioner is told (email and push, once), with every pick it would flip.
- Game day → Score corrections: Apply (the existing audited correction, refused if the saved score moved since) or Keep as is (audited; the
  same ESPN score never asks again). ESPN going back withdraws it. D5 still holds: ESPN never writes a final; it only proposes one.
- The Tuesday note lists decisions waiting: score corrections, Bowl changes, NFL schedule reviews.

## 2026-12-02 - Bowl team fill-ins need no review; Fix a bowl cards say what changed

Owner (2026-12-02, "Go ahead and make the fix"): the live check found a Puerto Rico Bowl card reading "Dec 22, 1:30 PM → Dec 22, 1:30 PM"
because ESPN had set its teams; around the Dec 6 announcements that would be some 46 such cards.

- The database logs a Bowl change only for a kickoff move or a replaced team; Team TBD filled in is not logged. The one fill-in already waiting
  is marked reviewed by the migration.
- Each card names the bowl and shows the old and new kickoff, or "Now A at B" with what it was.

## 2026-12-02 - Autopilot 3: Week 1 readiness runs by itself

Owner (2026-12-02, "Continue"): the next autopilot step from the inventory (D:/Pickem/AUTOPILOT_INVENTORY.md), "run all three by themselves the
week before the first lock and send you one result. You act only on a red line."

- A week before Week 1's first line lock the watchdog runs the opening-week checklist (season readiness and launch preflight folded in, the same
  read as the Season page) and emails and pushes one result. Only when something was not ready does it run once more a day before the lock.
- Looked at every six hours in August and September only, so the five-minute watchdog stays cheap; the preflight's odds check costs no credits.
- The free-limit warning now keeps the month's warned accounts when a read fails, so a failure can never cause a second warning that month.

## 2026-12-02 - Autopilot: a bowl with no line is flagged at its lock, not at kickoff

Owner (2026-12-02, "Continue with the other stuff"): the autopilot inventory's "a bowl with no line near lock" (D:/Pickem/AUTOPILOT_INVENTORY.md).

- An hour after a scheduled bowl's line lock time with still no official line, the watchdog alerts (email and phone) with the bowl named, so the line can be set under Bowl Pool → Lines to set before kickoff. Before this, the only alert came once the game had started without a line.
- Why an hour: the Bowl sync runs hourly and locks ESPN's preliminary line at the lock; a game still bare an hour later means ESPN never posted one, and asking sooner would page for a line the sync is about to lock.
- The Bowl Pool readiness page reads the same check.

## 2026-12-02 - Autopilot 4: free-limit warnings at 80%

Owner (2026-12-02, "Continue with the other stuff"): the next autopilot step from the inventory (D:/Pickem/AUTOPILOT_INVENTORY.md, item 4).

- The watchdog reads the accounts every six hours and warns the Commissioner by email and phone, once an Eastern month per account, about any account at or past 80% of a known free limit, with its figures. No reading or no known limit is never guessed at.
- The Tuesday note gains a free-limits line (a tick under 80%, a line to look at for each one past it, "?" when unreadable).
- Why monthly and not once: a limit that stays high (database size) is worth a reminder each month, never one every six hours. Nothing paid is ever turned on (owner: no paid services).

## 2026-12-02 - Commissioner control desk 9: Pool stats

Owner (2026-12-02, "1 yes 2 no 3 yes"): Pool stats is the last of the three numbers pages on the control desk.

- The same tiles, charts and tables, laid out as before (the two bottom tables stay level row for row, the figures stay under the axis): each card is a plate in a brass bezel with its name engraved, the tiles' figures in amber, the charts in the desk's colours, and the chosen player a lit brass chip.
- Nothing about the figures changes.

## 2026-12-02 - Commissioner control desk 8: Odds credits

Owner (2026-12-02, "1 yes 2 no 3 yes"): Odds credits is next on the control desk.

- Four gauges on flip cards: used this month, the month-end forecast, score checking (its tier) and credits per game, each with its lamp (green, amber from 70% of the free credits, red from 90%).
- The three charts (credits this month, credits per game, how fast finals arrive) each on a plate, drawn in the desk's colours; what each shows is behind its "i", and Total/Daily and Season/Last 14 are chips.
- The same figures as before, read from the grading dashboard.

## 2026-12-02 - Commissioner control desk 7: Free limits

Owner (2026-12-02, "1 yes 2 no 3 yes"): continue the control desk with Pool stats, Odds credits and Free limits.

- Free allowances: each account one line with its lamp (green, amber from 70% used, red from 90%, unlit with no reading), a brass meter with the month-end pace tick, the reading, and the share used at the right. The account's name still opens its own dashboard; a missing reading's set-up note is behind its "i".
- Database space: the total on flip cards and the largest tables as lines (size, share, rows).
- The same read as before; it never makes an extra Odds API request.

## 2026-12-02 - Commissioner control desk 6: Season

Owner (2026-12-02): the Season page is next on the control desk.

- The schedule: three gauges (games pinned, regular weeks, the season's state), the last automatic check and the season turnover as lines, and Check now.
- Season readiness checks: Season readiness and the Opening Week checklist, each one line with its lamp; anything to do listed at once, every check behind Show all, each detail behind its "i".
- Odds feed: one switch; the games it lists as lines with their spread.
- Import games: the full-season schedule (Validate, then Load and pin) and the in-season game import (Preview, then Import), each write behind its full confirmation.
- The same reads, imports and confirmations as before.

## 2026-12-02 - Commissioner control desk 5: Bowl Pool

Owner (2026-12-02, "merge and continue"): the Bowl Pool page is next on the control desk.

- Readiness is the verdict: Bowl Pool ready, or what needs you (team slots still open, schedule or settlement problems, workers behind), each its own line; schedule warnings show amber. When players see it and the first kickoff sit under it; the check time is behind the "i". A Refresh switch reads it again.
- Four gauges: Games, Lines in (neutral until a line is due; the due ones show below), Changes awaiting review, Next kickoff.
- Lines to set: each game with no line, due within a day or over, one line with its lock time, then the favorite as chips, the spread and Set line.
- Fix a bowl: ESPN schedule changes to review, the bowls already marked, a new kickoff for a postponed bowl, and record a disruption. Every confirmation keeps its full words.
## 2026-12-02 - Tuesday note: the week ahead is the next week

Owner (2026-12-02): the Tuesday note (email and phone) said "Week 12 has no games loaded yet", which was wrong.

- Cause: on Tuesday morning the week just played is still the active week (the handoff is Wednesday at 3 AM), and the note counted that week's games still to kick off: none.
- Now the note names the first of the active week and the next one to open that has games ahead (`weekAhead`), so Tuesday's note reads the coming week. Only a week still to open with no games is flagged; the season's last week, all played, says nothing.
