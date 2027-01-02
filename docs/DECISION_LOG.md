# Durable decision log

This log records project rules that future changes must not casually reverse.
Entries preserve the original reasoning; a later change marks an older detail
as superseded and records the current contract rather than rewriting history.

## 2027-01-02 — A bowl without its teams cannot be picked

The owner's Sheet showed a lit lamp on the Sugar Bowl semifinal while Picks showed nothing chosen. The lamp was a side ("favorite") chosen in the old
Commissioner preview before the teams were known: Picks dropped it when the teams came in (2026-12-07), the Sheet did not. Any player could also tap a
TBD box, and Save then refused every pick sent with it. Now a game waiting on its teams has nothing to pick: its boxes do not press, it is not counted
in To pick, and the old preview sides are no longer read anywhere (the `preview_selections` column stays, unused; supersedes the kept sides of
2026-12-16). Once both teams are set it is a pick owed like any other. Do not: let a side stand in for a team. Regression: `test/bowl-ticket-view.test.mjs`,
`test/bowl-pool-route-picks.test.mjs`.

## 2027-01-02 — A rolled-back database test makes its own teams

The Survivor practice test failed once on "games_away_team_id_fkey" (#1167). The database test files run side by side, and it borrowed the first teams in
the shared table: `scoring-scenarios.test.mjs` commits teams whose codes sort ahead of Arizona's and deletes them when it ends. A test that runs in a
rolled-back transaction now inserts its own teams there, with codes from its token; a test that commits its teams still uses `insertTestTeams`
(2026-12-15 rule below). Do not: take teams for a fixture from the shared table.

## 2027-01-01 — A bowl's new kickoff from ESPN is applied by itself

The Rose Bowl moved from January 1 to January 2 for weather. ESPN had the new time, but the matchup freeze refused it because the game had picks and a
locked line, and the owner had to record it by hand minutes before the old kickoff. A scheduled game that has not started now follows ESPN to another
future kickoff, keeping its picks and locked line, with a card for the Commissioner to review (supersedes the freeze on a confirmed kickoff). Teams, a
started game and a postponed game stay frozen. Regression: `test/integration/bowl-pool-season-rehearsal.test.mjs`.

## 2026-12-28 — Playoff elimination also answers on days without a game

The owner asked that a player who is about to be eliminated, likely before the playoffs, be put out accurately and on time. Elimination is a playoff
rule, so it takes effect when the Wild Card round opens for picks. It could not: the database takes no eligibility snapshot on a day without a playoff
game, and the loader treated that as an error, which would have stopped The Slate, Standings and pick saves on most days of every playoff week. With no
snapshot the loader now runs the same math live (read only). Regression: `test/playoff-eligibility-off-days.test.mjs`.
## 2026-12-28 — Bowl flip boards spin once a day

The owner: all Bowl Pool flip boards animate only once per day, on first load. Each board (the sheet's wins, the games-left count, and the classic
Bowl Card's two) spins on its first showing of the day on that phone, then stands on its number until the next day. The Workshop's try-out tiles
still replay. Regression: `test/bowl-flip-once-a-day.test.mjs`.
## 2026-12-28 — The page never zooms out

The owner: the app can zoom out past normal and there is never a need for it. Something wider than the phone widened the page, and the phone
shrank it all onto blank space. The page now has a minimum scale of 1 and clips sideways overflow at its root; wide tables still scroll in their
own boxes and pinching in still works. Regression: `test/no-zoom-out.test.mjs`.
## 2026-12-28 — The Bowl sheet on a sideways phone

The owner: on a sideways phone no picks could be scrolled into view. The heading took the whole short screen. On a screen 520px tall or less the
Bowl pop-up now scrolls as a whole and the sheet is sized to the screen. Regression: the sideways test in `test/visual/clubhouse-bowl.visual.spec.ts`.
## 2026-12-28 — The Treasurer page goes live

The owner: go live with the Treasurer page for Steve. The Lab try-out of 2026-12-05 is now stored (`treasurer_payments`, `treasurer_payouts`,
server-only). Steve carries `players.is_treasurer` and opens it from his name menu; the Commissioner can too. Checkmarks only: the app never moves
money. Every tick is written to the history. Regression: `test/treasurer-route.test.mjs`.

## 2026-12-28 — Elimination is a day-start rule before the playoffs too

The owner: a player who can still tie for the lead at the start of a day picks that whole day; once they cannot at the start of a day they are out,
may pick no more, and their picks from that day on are voided. This now applies in the late regular season as well as the playoffs (supersedes
"playoffs only"). The math runs live from the start of each Eastern day, counting every pick still to come and, this week, only picks not used on an
earlier day. The score sync voids the picks before grading. Survivor is not affected. The Slate asks one small total (`pickem_season_win_totals`)
first, so its late-season read budget rose from 18 requests to 19. Regression: `test/playoff-eligibility-off-days.test.mjs`.

## 2026-12-17 — Bowl Pool: everyone sees whose pick is in

Zac saved his bowl picks and the owner's sheet still showed him with none. Since #1151 the Commissioner saw only their own "pick in" lamps like
every player, so nobody could see whether anyone else had picked until kickoff. Owner: show everyone a gold lamp when a player's pick is in, the team
still hidden until kickoff, as Survivor's lamp already does. The Bowl Pool read now sends a marker (never the team) for every active entry's pick on
a bowl still to come; an opted-out player's picks show to them alone. Supersedes "only to the player who made it" in 2026-12-16.
Regression: `test/bowl-pool-route-picks.test.mjs`.

## 2026-12-17 — Competition parity, Bowl Pool part: line history, locked lines, append-only pick history, no Commissioner exceptions

The owner asked whether Pick'em, Survivor and the Bowl Pool are held to the same standard. Measured from code, the live Health page and backup row
counts: kickoff locks, hidden picks, missed-pick rules, row security and backups are equal; six gaps were not. Owner: fix all of them, Bowl first,
corrections applied by the Commissioner's tap like the NFL, no pick-changes list on the Commissioner pages, and the optional locked-line guard.
This change covers the Bowl part:
- Locked Bowl lines were never recorded (0 history rows): the schedule pull saves a line already locked once its lock time has come, so the lock
  step that wrote the history found nothing to lock. The database now writes `bowl_pool_spread_history` whenever a line becomes locked; lines
  locked before are filled in "(recorded late)". The app no longer writes it.
- A locked line cannot change, Bowl or NFL (a future audited correction may, inside its own transaction). Deleting an NFL line stays allowed
  for a rescheduled game.
- `bowl_pool_pick_history` is append-only like `audit_logs`; its `pick_id` foreign key (ON DELETE SET NULL, which edited history rows on
  every clear) is dropped.
- `save_bowl_pool_submission` and `validate_bowl_pool_entry` lose the Commissioner's early-entry and late-opt-out exceptions (ruling 2026-12-16).

## Where older decisions are

This file holds the most recent entries, newest first (the last day or two).
Older entries are archived unchanged, with the same standing, and are found
with a text search (for example `grep -rn "Survivor" docs/decisions`):

| Archive | Entries |
| --- | --- |
| [2026-12-early.md](decisions/2026-12-early.md) | 2026-12-02 to 2026-12-14 |
| [2026-11-late.md](decisions/2026-11-late.md) | 2026-11-15 to 2026-11-30 |
| [2026-11-early.md](decisions/2026-11-early.md) | 2026-11-01 to 2026-11-14 |
| [2026-10-late.md](decisions/2026-10-late.md) | 2026-10-05 to 2026-10-31 |
| [2026-10-early.md](decisions/2026-10-early.md) | 2026-10-01 to about 2026-10-06, plus the undated polish entries appended after them |
| [2026-Q3.md](decisions/2026-Q3.md) | 2026-08-09 to 2026-09-29 (including REF-001 to REF-034) |

Add new entries at the top of this file. When it passes about 60 KB, move
every entry but the newest day or two into a file under `docs/decisions/` (one per
half month; add to it if it exists) and add or update its row above. (It is read
at the start of every change, so short is cheaper.) Past 60 KB
`test/project-reference-system.test.mjs` fails until it is archived.


## 2026-12-17 — Competition parity, part 2: a bowl final ESPN changes is caught and fixed with one tap, as for the NFL

Owner, 2026-12-17 ("Yes address all three except a pick changes list in the commish view"), from the competition parity audit: the NFL
re-checks a graded final against ESPN for three days and asks the Commissioner (autopilot 5, 2026-12-02); the Bowl Pool never looked again.

- The Bowl worker now compares each final of the last three days with ESPN on every run (`checkBowlScoreCorrections`, after the scores
  stage). A difference is a review in `bowl_score_correction_reviews`, confirmed by two looks 10+ minutes apart; CollegeFootballData, when
  set up, must not disagree before the Commissioner is told. The note is its own kind, "Bowl Pool score correction", pointing at the Bowl
  Pool page.
- Applying is the Commissioner's tap, never automatic (owner's choice, same as the NFL): `apply_bowl_score_correction_review` changes the
  score and grades every graded pick on that bowl again with `grade_bowl_pool_final_picks`, so the rule cannot drift and the pick history
  records each new result. It refuses a review already settled, a saved score that moved, and a season whose champion is crowned (the crown
  is final; that case is settled by hand). Keep as is never asks again for the same score.
- The look never stops a worker run: a failure is a `bowl_scores` warning and the run's result says `scoreCorrections.failed`.
- The Game day card is the same component, given the Bowl endpoint and wording.
## 2026-12-17 — Competition parity, part 3: every Pick'em and Survivor pick change is kept for good

Owner, 2026-12-17 ("Yes address all three except a pick changes list in the commish view"). The Bowl Pool keeps every pick change in
`bowl_pool_pick_history`; Pick'em and Survivor logged the whole slate after each save, but the annual turnover keeps only the last save per
week, so how a pick changed was lost after the season.

- `replace_unlocked_picks` and `replace_unlocked_survivor_pick` now wrap the earlier functions (renamed `*_before_history_20261217`): a save
  that changes anything writes one `ats_pick_changes` / `survivor_pick_changes` audit row listing each game's team before and after (null =
  no pick). A save that changes nothing writes none. These actions are not in the turnover's prune list, and audit rows are append-only.
- Records only: no list of pick changes in the Commissioner's view (owner).
- `pick_history` (supabase/006) was never written and had no rows; it is dropped.
## 2026-12-17 — Competition parity, part 4: the backup check covers every competition and catches lost rows

Owner, 2026-12-17 ("Yes address all three except a pick changes list in the commish view"). The daily backup's own check required rows only
in Pick'em's core tables; a backup missing Survivor or the Bowl Pool would have passed.

- `REQUIRED_TABLES` adds Survivor entries and picks and the Bowl Pool's seasons, games, teams, entries and picks (all hold rows in the
  2026-12-16 backup, so no false failure).
- New shrink check: the tables kept for good (`KEPT_TABLES`) are compared with the previous backup's counts. Under three quarters of the
  earlier rows, or none, fails the run in its last step, after the backup is saved; the health check then reports it. Counts are the only
  thing uploaded unencrypted, and the public log prints them already.

## 2026-12-16 — The logo refresh uses the owner's token, so it can really merge itself

Found while merging #1151: checks started by `workflow_dispatch` land on the commit but GitHub never counts them toward main's required
checks (the pull request's check list stays empty and it reads BLOCKED; tried again on a probe branch without "[skip ci]": same). The
yearly logo refresh relied on them, and nothing the workflow's own token does starts a workflow, so its "merges itself" (2026-12-05)
could never have merged. Owner chose "fully automatic": the logo push, the baselines push, the pull request and the merge use the
repository secret `LOGO_REFRESH_TOKEN` (a fine-grained token the owner creates; Claude never handles it), tried first and used only if
it still reads the repository. Without it, or expired, the refresh starts the checks by name, reads them from the commit, and leaves the
pull request for the Commissioner's "Merge" saying why. The same finding changed the local recording routine: it rewords the newest
commit to drop "[skip ci]" and force-pushes from a person's clone, so the pull request's own checks run.

## 2026-12-16 — The clubhouse is part of the site for every player; its way in is a light switch again

The clubhouse beta is gone (owner: "get rid of the beta mode altogether and just make it part of the site now"). Every signed-in player has
the header's light switch and `/clubhouse`; the classic pages stay the default. Removed: the per-player Clubhouse On/Off (One player), the
Clubhouse for everyone launch switch and its Aug 1, 2027 date (`src/lib/clubhouse-opens.js`, `src/lib/pool-settings.ts`), the PATCH on
`/api/admin/players` and `clubhouseAccess` on `/api/profile`. The columns `players.clubhouse_access` and `pool_settings.clubhouse_open`
stay in the database unused (no data is deleted). Supersedes the 2026-12-03 Aug 1 opening and the 2026-11-18/28 beta entries.

The neon OPEN sign in the top bar (2026-11-28) is a light switch again (owner): an ivory wall plate with a rocker lever, no label and no
screws. Down on the classic site; up with a warm glow in the clubhouse. Pictures: `site-nav-light-switch-up.png`,
`site-nav-light-switch-down.png` (were `site-nav-neon-open-*`).

## 2026-12-16 — The Commissioner plays on everyone's schedule; NCAA Bowls never goes away; the rule book's own page is gone

Owner: "I can go on the same snapshot schedule as everyone. I don't want to be able to enter bowl after first kickoff ... it shouldn't
ever go away ... The classic rule book can go away since it's on the clubhouse permanently."
- Season Snapshot: no early view for the Commissioner; everyone gets it once Week 6 settles (`season-snapshot-loader.ts` has one path).
- Bowl Pool: no Commissioner preview before launch (the API answers 404 and refuses saves for everyone until the opening), no seat after
  the first kickoff, no view of who has picked a game still to come, no new side pick on a game without teams. A side already kept from
  the old preview comes back unchanged when sent again, so a saved entry still submits.
- NCAA Bowls is always in the header for everyone (`data-nav-bowls` and its date rule are gone); before launch the page says when it opens.
  Only the clubhouse's poker table follows the date.
- `/clubhouse/rules` (the rule book on its own page, Commissioner-only) is removed; the address redirects to `/clubhouse#rules`, the
  Rulebook in the room, which every player has.

## 2026-12-16 — The daily backup is tried four times a day (procedures audit)

- Problem (measured Nov 25 - Dec 16): GitHub started the 09:17 UTC backup 10 to 21 hours late, and on Dec 1 and Dec 9 no backup ran at all that calendar day; the longest gap was 32 hours.
- Decision (owner said yes, 2026-12-16): `database-backup.yml` is scheduled at 09:17, 15:17, 21:17 and 03:17 UTC; a `due` job exports only when the newest backup is 20 hours old or more (read from GitHub's artifact list), so a punctual day still has one backup. A manual run always exports. Every export is the artifact `pickem-production-backup` (one fixed name).
- /api/health/backup now judges the newest backup file's age, not the latest run's: a try that found a fresh backup does nothing but still succeeds. A failed try is still unhealthy at once; the two-day window is unchanged. Until the first file under the fixed name exists it uses the run's time.

## 2026-12-16 — Checks audit: screenshots on eight machines; the database check runs only database tests

- Decision: the `visual` check and the picture recording run as eight shards (`visual (1/8)` to `visual (8/8)`), not six. Separately (#1146), the required database check runs only the database and browser tests (`PICKEM_DRILL_DATABASE_ONLY`); the unit tests stay required through `verify`.
- Why (owner asked for a checks audit like the tests one; measured on recent runs): with six shards the last one took about 106 s of tests against 50-75 s for the others, because shards split by count and the slow Standings pictures sit together at the end. Simulated from measured test times, eight shards bring the slowest to about 77 s. The database check repeated the whole unit suite (about a minute) on the shared test database every pull request queues for.
- Do not: use `PWTEST_SHARD_WEIGHTS` (undocumented; it balanced to about 70 s in the simulation but could vanish in an upgrade, and fixed weights drift as tests are added).

## 2026-12-16 — Bowl Pool recap email: team chips, covering check, entries-left count later

Owner, looking at the December 15 recap email: the "entries remain" line waits until two thirds of the bowls are done, and then sits under the results picture as a small grey line ("much more subtle"); a green check marks each team that covered; and the picks show as in the NFL recap, the team picked on a chip coloured by its result ("TLSA W" green, "KENN L" red; no pick that counted as a loss is "— L"). The count line is decided when each recap is built (bowls final or called off, against the whole season); recaps already sent keep what they said.

## 2026-12-15 — Classic Bowl Card: a graded pick keeps its team, in green or red

Owner, looking at the Salute to Veterans results on the classic Bowl Card: "Just keep the 3 letter names and turn them green or red". A graded pick now keeps the team it was on (TLSA, KENN) in the card's win green or loss red instead of turning into W or L, and the viewer's own row is coloured the same way (it stayed plain before). A screen reader hears "won" or "lost" after the team. A result with no pick behind it still reads W or L.

## 2026-12-15 — Bowl sheet glide check measured in time, not frames

The clubhouse Bowl sheet test checks that the sheet glides onto a bowl instead of popping there (owner, 2026-12-13). It counted animation frames part way (8 or more); a busy CI machine drew only 5 frames of the same 324 ms glide where a free one draws about 14, and failed #1130. It now asks for at least 3 frames part way and at least 120 ms part way: a pop is part way for no frames and no time (checked by making the glide instant: the test fails).

## 2026-12-15 — Test database: retire the players earlier runs left active

The database check kept failing now and then with "canceling statement due to statement timeout" (on #1131 and #1134 today, in ensure_survivor_entries and the August 1 rollover). Cause: the integration and browser tests add players and never retire them, about 40,000 by now, and every test season hands each active player a Survivor entry, as the rollover carries each one over. Players cannot be deleted (their audit rows are append-only), so a step before the tests makes players older than two hours inactive. Runs on the shared database take turns and make their own players, so none of a run's own players is touched. The report step now also prints the active count.

## 2026-12-15 — Classic Bowl Card shows picks from kickoff

The owner saw the classic Standings Bowl Card show a dot for every other player on the Salute to Veterans Bowl after it kicked off, while the clubhouse sheet showed everyone's team. The server already sends every pick from kickoff; the card only ever drew W or L for other players, so a pick stayed a dot until its game was graded. Other players' cells now show the team from kickoff and W or L once graded (the clubhouse rule). The test data only revealed picks for graded games, which is why no screenshot caught it: `bowl-final-pending` now carries pending picks on its live game, and a behaviour test checks the teams show.

## 2026-12-15 - Database test team codes drawn again on a clash; a set-aside Slate loader says nothing

- Decision: every database test that makes teams goes through `insertTestTeams(admin, build)` in `test/integration/test-supabase.mjs`, which draws the code's random two-character ending again if a code is taken. `season-ladder.test.mjs` picks a year with no sync runs in it instead of any random one. In `src/lib/use-slate-board.ts` a bootstrap load that was set aside (the page left, or React's development mode starting it twice) returns before reporting a failure. The Slate hang test runs on the page's clock and jumps past every wait at the end to prove nothing late turns up as an error.
- Why (owner's second efficiency pass, from the database check's failures since 2026-12-12): a run that fails before its clean-up leaves its teams behind, and with 1,296 endings later runs met them ("P00po" twice, "P0094"). The Slate showed its games and "taking too long" together once in a local development run with the page's clock; it could not be made to happen again (10 runs with and without the guard), so the cause is not proven; the guard closes the one path found that could do it. The statement timeouts in the database check are not addressed: the shared test database holds about 40,000 leftover test players (audit rows are append-only, so they cannot be deleted), and that it causes the timeouts is not shown.
- Do not: insert test teams without `insertTestTeams`.

## 2026-12-15 - Required checks as three jobs side by side; builds start from main's cache; the randomized certification's reference answer builds its date format once

- Decision: `quality.yml`'s `verify` is split into `static-checks` (migration names, lint, types, audits), `unit-tests` and `build`, run side by side; `verify` waits for all three and passes only if each passed (it keeps its name: branch protection requires it). `build` and each screenshot shard restore Next's build cache from main's last run (`actions/cache/restore`), and main saves a fresh one. `test/support/season-certification.mjs`'s `easternDay` builds its `Intl.DateTimeFormat` once.
- Why (owner's second efficiency pass, measured): `verify` ran lint 23 s, types 18 s, tests 68 s and build 36 s one after another (about 3 minutes). A warm Next build took 13 s against 40 s cold (Next 16.5 keeps the cache by default; CI threw it away). Building once for all six shards was ruled out: the shards would wait for that build. The randomized eligibility certification took 31 s, nearly all in the test's own reference answer building a date formatter on every call; it takes about 3 s now, the same 5,000 cases and checks.
- Also measured and left alone: running the unit tests in one process instead of one per file gained nothing (26.8 s against 27.0 s on the 163 files that could share one), and skipping screenshots for server-only changes would have skipped none of the last 330 merges.
- Do not: put the checks back into one job, or name the gate anything but `verify`.

## 2026-12-15 - Every date formatted through dateFormat(); a lint rule keeps it so

- Decision: the 44 places that built a date formatter on every call (`new Intl.DateTimeFormat(...)`, or `toLocaleString`/`toLocaleDateString`/`toLocaleTimeString` with options) use `dateFormat(locale, options)` from `src/lib/date-format.js`, which builds each format once. `eslint.config.mjs` refuses both forms anywhere in `src/` but that file.
- Why (owner's second efficiency pass): building a formatter costs about 75 µs, using a built one about 2 µs (measured). The shared helper already existed for this reason, but newer code (the clubhouse feed, the chalkboard, the Slate's kickoff labels, the Bowl Pool page, the Commissioner pages) had gone around it. The CPU saved on Vercel is small (milliseconds a page); it is free and it is the phones' time too.
- Do not: build an `Intl.DateTimeFormat` or call `toLocale*String` with options in `src/`; call `dateFormat`.

## 2026-12-15 - A merge that touches nothing the site is built from is not deployed

- Decision: `scripts/vercel-ignore-build.mjs` also skips a production build when every file changed since the last deployed commit (`VERCEL_GIT_PREVIOUS_SHA`) is under `test/`, `docs/` or `.github/`, or a top-level `.md`. If that commit is missing from Vercel's shallow clone, or git cannot answer, it builds. Tested on real merges: #1128 and #1129 (tests and docs) would have skipped; #1127 (the email renderer) builds.
- Why (owner's second efficiency pass): 27 of the 331 merges in the month before changed no file of the site. Each still made a deployment (Functions Storage, the Hobby plan's 100 deployments a day) and made every phone with the app open load the page afresh on its next tap.
- Do not: add a path here that the build reads (scripts, supabase, config files); when unsure, build.

## 2026-12-15 - Nine screenshot baselines that were copies of others removed

- Decision: removed the pictures that were identical to the pixel to another one and add nothing: the Commissioner desk's night pictures (watchdog warnings at both sizes, the feel test, the Treasurer; the desk is the same by day and by night by design) and the Slate's "How it works" opened and new-player pictures at both sizes and in the playoffs (the Slate starts open, so they were `upcoming-unpicked` and `playoff-upcoming` again; the behaviour test still taps it open and shut).
- Why (owner's second efficiency pass): a pixel comparison of all 529 baselines found 12 groups of copies. Six other copies stay: they are different states that rightly look alike (forfeited and eliminated in the playoffs, a Bowl card folded away on a desktop).
- Do not: add a night picture of a Commissioner desk page; it cannot differ from the day one.

## 2026-12-15 - Pictures compared on Linux only; a local run checks everything else

- Decision: `playwright.visual.config.ts` sets `ignoreSnapshots: !process.env.CI`, and the email picture comparison in `test/email-artwork-baseline.test.mjs` runs on Linux only (or when recording). The committed Windows email pictures (`test/email-artwork-baselines/win32/`) are removed.
- Why (owner's second efficiency pass): the baselines that count are the Linux ones, recorded and compared on CI. Windows pictures were last recorded in October, so on this PC `npm test` always failed one test and every local screenshot run failed its pixel checks, which hid real failures among known ones. A local run now passes or fails on behaviour alone, and CI judges the pixels. Docker (the other way to compare Linux pictures locally) is not installed here.
- Do not: commit Windows pictures, or read a local screenshot run as a pixel check.

## 2026-12-15 - Screenshots on six machines; pictures recorded on six; the email pictures checked once

- Decision: the `visual` check in `quality.yml` runs as six shards (`visual (1/6)` to `visual (6/6)`), not four. `visual-baselines.yml` records on six machines too (`record (1/6)` to `record (6/6)`): each uploads only the pictures it wrote (newer than a marker touched before the run), and a `collect` job joins them into the one `linux-baselines` artifact with `actions/upload-artifact/merge`, which `commit` uses as before. The email artwork baseline is no longer run again in shard 1: `npm test` in `verify` runs the same file on the same pictures. `scripts/logo-refresh-merge.mjs` exports `VISUAL_SHARDS = 6`, and `test/logo-refresh.test.mjs` keeps it equal to the workflow's matrix.
- Why (measured on the last runs, owner asked for a testing efficiency pass): recording took 11 minutes on one machine, on every screen change; the check took about 5 minutes. Shards split the test list by count and the slow tests bunch up, so with four one shard finished 70 seconds before the slowest. A replay of real test times gives a slowest shard of about 3.5 minutes with six and about 4 with four (each shard also spends about 90 seconds starting and building). Eight would gain 20 more seconds but, with `verify` and `database-lifecycle`, two pull requests at once would pass the free plan's 20 concurrent jobs. Recording on six takes about 4 minutes.
- Supersedes: "Do not shard `visual-baselines.yml` (it has to produce one artifact)" from 2026-10-24. It still produces one artifact. Without `prune` that artifact holds the changed pictures, not all of them; with `prune` it holds every picture a test uses.
- Do not: upload every `*-linux.png` from each recording shard (a shard's untouched copy would overwrite a picture another shard just recorded), or name a single shard in a required check.

## 2026-12-15 - Email pictures drawn on a snug canvas first; one file for the email picture checks

- Decision: `renderEmailArtwork` draws on a 1,200-pixel canvas first, and draws again on a taller one only when the card reaches the canvas's bottom edge (where it may have been cut off): next the old bound from the snapshot's size (600 + 2 × its JSON length), then doubling, up to 32,000. The result is trimmed as before. `test/email-artwork-render.test.mjs` and the drawing part of `test/pool-action-visibility.test.mjs` move into `test/email-artwork-baseline.test.mjs`, which draws each sample picture once and runs every check on it.
- Why (measured, during the owner's testing efficiency pass): drawing cost follows the canvas, not the card. The old canvas was the snapshot bound every time: 4,036 pixels for an 803-pixel weekly recap (3.1 s), 2,574 for a 963-pixel Bowl recap (1.4 s). On the snug canvas they take 0.4 s each, and all 26 sample pictures (both densities, plus a 40-player recap that needs the retry) come out byte for byte the same; 24.7 s becomes 8.7 s. Every recap, reveal and Slate picture is drawn on Vercel when an email goes out or is previewed, so this is less function CPU as well as faster tests. Three test files drew the same pictures again; together they took about 57 s of test time, now 8.
- Do not: guess the final height from the row count (no row count may cap a picture), or drop the retry: a card that touches the bottom edge is drawn again.

## 2026-12-15 - Screenshot tests wait for the page to hold still, not a fixed pause; lazy images loaded at once

- Decision: `holdStill(page, target?)` in `test/visual/images-loaded.ts` takes the place of the fixed pauses before screenshots and measurements (standings, Commissioner, clubhouse, Lab, Bowl, Slate, account, Trophy Room): two frames pass, every finite animation finishes, then two screenshots 100 ms apart must match (it gives up quietly after 5 s so the assertion reports). It also replaces the standings `settled()` helper. `imagesLoaded` first switches lazy images to eager, and afterwards decodes every picture the stylesheet draws (CSS backgrounds such as the clubhouse room), which `document.images` does not list: a recording pass re-recorded a playoff ticket with grey where the room should be. `stuck-link` and the Standings retry test run the page's own clock (`page.clock.runFor`) instead of real waits. Pauses that are part of what a test checks stay: a drag held still before letting go, "nothing moves for a while" checks (Lab race, Workshop board at rest, the clubhouse's blinking and stays-put checks), sheet gestures, and the Slate hang test, which stays on real time (jumping its clock left the games and "taking too long" on screen together; looked at on its own).
- Why (measured on CI, owner's testing efficiency pass): the fixed pauses added up to 308 s of the suite's 2,264 s of test time, mostly 1.2-1.6 s after every flip, dial turn and Bowl card in standings and Commissioner, whatever the page did. And a lazy image below the fold never starts loading, so `imagesLoaded` ran out its whole first 15-second wait before its retry fetched it: every Lab Survivor practice test took 16-18 s for that alone.
- Do not: add a fixed pause before a screenshot (use `holdStill`), or wait for images without loading the lazy ones.

## 2026-12-15 - One sweep for hidden picks across every page

Owner asked for a unified secret-picks pass after the Bowl tiebreaker leak (#1120) was spotted by eye. test/secret-picks-sweep.test.mjs runs every page a phone reads (home, Big Board, totals, Survivor, Season Snapshot, Trophy Room, chat, profile, badge, Bowl Pool) and the Commissioner pages that read picks (pool stats, integrity rehearsal, grading dashboard, operations map, game exceptions, extra picks, Bowl readiness) against a full fictional pool, as a player and as the Commissioner, in the regular season, late season and playoffs and during the bowls. Each page is read twice, the second time with one player's hidden choice changed (Pick'em pick, Survivor pick, Bowl pick, tiebreaker, unsaved Bowl choices); any difference fails and names the field. A check proves it can see picks: changing a pick on a game under way must change the Big Board / Bowl Pool / Survivor. Against the Bowl route before #1120 it fails with standings.tiebreakerTotal. Today nothing leaks. The fake database learned lte, gte and JSON-path reads.

## 2026-12-15 - Sign-in loop investigation: an outage is never a sign-out; one verdict; every PIN re-ask recorded

Owner asked for a deep investigation of the Dec 12 loop (installed iPhone app flipping between the loading football and the PIN screen after opening Notifications in the clubhouse; #1080 added the loop breaker). Root cause could not be proven: no server logs survive (Hobby keeps an hour, Supabase Auth logs a day) and the PIN line was not captured. Investigation: read auth-js 2.120 (lockless refresh, a failed renewal cached 60 s, a still-valid token kept after a refused renewal); drove the real app in a browser against a scripted Supabase Auth and app server through 17 scenarios (dead refresh token, network blips, lost rotation answer, phone clock 5 min slow, 12 s renewal, installed-app mode with the badge and notification banner, Notifications tapped, sign-in service down 20 s and 60 s). The upgrade on Dec 5 (2.119.2 -> 2.120.0) changed nothing in auth.

Faults found and fixed:
1. A sign-in service outage longer than about 25 s sent the player to the PIN screen even with a valid token, and since #1080 erased the saved sign-in. Now a renewal that cannot reach the service (network, 5xx, 429, a lost race) is an outage: the page says it is having trouble and recovers by itself; the saved sign-in is kept (probe: 60 s outage, back by itself at 86 s, no PIN screen).
2. A token whose renewal was turned down is still used while it has more than 5 s left (Supabase keeps it for the same reason); before, anything under 60 s was thrown away.
3. The PIN screen decided signed-in with its own check (raw /api/profile) while pages used fetchWithSession: two verdicts that could disagree, which is the shape of the loop. The PIN screen now makes the pages' own check, so they cannot pass a player back and forth.
4. The server answered 401 (sign in again) for any token-check error with status 400/401/403, including a failure to fetch the signing keys. Now only a token the check turns down (expired, bad signature, malformed, session gone) is 401; a check that could not be made is 503.
5. Evidence: every refusal notes a short reason code and page; the next PIN sign-in sends it and it appears on Commissioner -> Health under warnings (job Sign-ins, `The app asked a player for their PIN again.`), in the weekly note and Sentry. A phone that never signed in notes nothing. Probe kept at D:/Pickem/tmp/signin-probe.

## 2026-12-15 - Email pictures: space held, file host primed

Owner: the email pictures seem slow to load. They are already drawn once before sending and stored as small files (6 to 25 KB) with a one-year cache, so their size is not the cause. Two changes: each stored picture's name now carries its size and the email gives the picture its height, so the mail app holds its space and nothing jumps while it loads; and right after a picture is stored the sender fetches it once, so the file host has it ready before the first reader opens the email instead of fetching it from storage on that first open.

## 2026-12-15 - Bowl emails laid out like the NFL Slate

Owner, on the first "Bowl Pool lines are set" email: "Why are these different from nfl? NFL has game times and is formatted better." The Bowl lines picture and the nightly Bowl recap now use the Slate's rows: kickoff time (Eastern) on the left ("Final" on the recap), the bowl's name over bold teams, a large teal line, shaded rows, games in kickoff order (they had come out in database order: the 9 PM game above the 5:30 PM one), and the Slate's note under the lines.

## 2026-12-15 - Bowl worker runs every five minutes while a line is due to lock

Owner sent the Health page on the first Bowl game day: "A scheduled pool message is stuck" (Bowl Pool lines are set) and "1 reminder has been waiting more than 30 minutes". The email waits for the day's lines to be locked, and the Bowl worker that locks them ran only every 55 minutes before the first kickoff, so the 8 AM lock (and the email) could wait up to an hour. bowl_sync_interval now returns five minutes whenever a bowl still to kick off is past its line-lock time without a locked line.
