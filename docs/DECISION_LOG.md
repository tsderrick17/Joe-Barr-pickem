# Durable decision log

This log records project rules that future changes must not casually reverse.
Entries preserve the original reasoning; a later change marks an older detail
as superseded and records the current contract rather than rewriting history.

## Where older decisions are

This file holds the most recent entries, newest first (the last day or two).
Older entries are archived unchanged, with the same standing, and are found
with a text search (for example `grep -rn "Survivor" docs/decisions`):

| Archive | Entries |
| --- | --- |
| [2026-12-early.md](decisions/2026-12-early.md) | 2026-12-02 to 2026-12-04 |
| [2026-11-late.md](decisions/2026-11-late.md) | 2026-11-15 to 2026-11-30 |
| [2026-11-early.md](decisions/2026-11-early.md) | 2026-11-01 to 2026-11-14 |
| [2026-10-late.md](decisions/2026-10-late.md) | 2026-10-05 to 2026-10-31 |
| [2026-10-early.md](decisions/2026-10-early.md) | 2026-10-01 to about 2026-10-06, plus the undated polish entries appended after them |
| [2026-Q3.md](decisions/2026-Q3.md) | 2026-08-09 to 2026-09-29 (including REF-001 to REF-034) |

Add new entries at the top of this file. When it passes about 60 KB, move
every entry but the newest day or two into a file under `docs/decisions/` (one per
half month; add to it if it exists) and add or update its row above. (It is read
at the start of every change, so short is cheaper.)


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

## 2026-12-14 - Bowl tiebreakers hidden until the title game kicks off

Owner: "Tiebreakers need to be hidden on bowl pool!" The Bowl Pool read sent every player's National Championship total guess, and the Bowl sheet and classic Bowl Card showed them. The server now sends another player's guess only once the title game has kicked off (like a pick); each player still sees their own. Nobody else's, the Commissioner's view included. Standings rank by guesses only once the title game is final, so the order gives nothing away earlier.

## 2026-12-14 - Bowl sheet holds still while the mouse is down

Owner: on a computer, dragging the Bowl sheet's scroll bar, the columns tried to set on a column while still dragging, showing the games twice. Only a finger counted as holding the sheet, so a pause mid-drag set off the ease onto a bowl, which then fought the drag. A mouse press on the sheet (its scroll bar included) now holds it too; it eases onto the nearest bowl once the mouse is let go.
## 2026-12-14 - Survivor keeps its green check

Owner: "I'm also fine keeping the check marks for wins on survivor." The Survivor logos' win badge goes back to the round green check; the W/L tags stay on the Big Board's picks.

## 2026-12-14 - W and L tags one size

Owner: "The W/L little boxes should be the exact same size." The tag is now a fixed 13 x 12 px box with its letter centred (it was sized by its letter, so W was wider than L).
## 2026-12-14 - Bowl games: the same room either side

Owner: "just a bit of room to use to the left of the first team... more of a sense of symmetry." Each Bowl game had 8 px of padding and a 3 px bar slot on its left and none on its right (22 px vs 11 px to the day card). Now 6 px each side, and an owed game's gold bar is an inset shadow that takes no room: 17 px either side.

## 2026-12-14 - One word for sending picks: Save

Owner: "the only names that should change are for consistency in pick making" and "Yes go ahead with the save language." The clubhouse ticket button says Save picks / Save changes / Saving… / Saved ✓ (was Submit picks / Submit changes / Sending… / Submitted ✓), matching the Bowl ticket and the classic Slate. The unsaved-picks question says Your picks aren’t saved yet / didn’t press Save / Save my picks / Leave without saving. The Survivor table's Make pick button is now Pick. Nothing else renamed.

## 2026-12-14 - Automatic chat notes light the envelope for everyone

Owner: "I don't remember seeing the new message red notification pop up in the chat for the bowl season stuff." The Bowl Pool's automatic chat notes are posted under the Commissioner's name, and the envelope never counted a player's own messages, so the Commissioner never saw it for them (every other player did). Now a message counts as new when someone else wrote it or it is an automatic note (announcement_key set).
## 2026-12-14 - The last week number is centred on its line

Owner: "14 isn't centered on the line it's labeling." The last week's name was always end-aligned to keep it inside the chart. Now it is centred like the rest whenever half of it fits in the 14 px right margin (any week number); a longer playoff name still ends at the edge.
## 2026-12-14 - Lamp-lit boards: a softer glow that reaches lower

Owner: "The lamp lit effect on the tables looks good. However it's a bit too bright and concentrated. It should bleed lower on the views, not just be pointed at the top part. It should still feel as though it's lit from above." The night glow on the Big Board and Survivor table is now dimmer at its brightest (.34 to .2) and spread wider and further down (ellipse 62% x 34% to 95% x 80%), still centred just above the top edge.
## 2026-12-14 - Big Board: W / L tags, wider picks, centred pills

Owner picked option C of four mocks: a finished pick shows a small W or L tag in the top right corner of its box instead of a check or cross beside the team (colour stays). The Survivor logo badge is a W tag to match. With no Survivor column the two picks take its room (31%, 30% with Larger Text); with Larger Text the picks widen to 23% so the tag clears the team. The year and week pills drop the letter spacing after the down arrow and take back its blank edge, so the words sit in the middle.

## 2026-12-13 - A cancelled pull springs the pop-up back

Owner: "It's almost as though all of these windows have a little wiggle room. The exact spot where they settle changes slightly sometimes." Measured every pop-up on a phone: letting go, tapping, catching it mid-spring and pushing up all return it to the exact pixel. A touch the phone cancels part-way (touchcancel: a banner, a system swipe) was not handled, so the sheet stayed where the finger left it. Sheet now springs back on touchcancel and is never put away by one.
## 2026-12-13 - Season Snapshot: every other week number when crowded; slightly thicker lines

Owner: "The bottom axis is getting a little crowded. Also is there any way to make the lines ever so slightly thicker? They seem to get thinner on this scaled down view." When a week has less than 26 px (the whole season on a phone), the chart numbers every other week, counted back from the latest so the latest always shows. Lines go from 3 to 4 px when the weeks are squeezed (whole pixels: 3.5 drew 3 or 4 pixels thick depending on where a line fell, so it was dropped): a ribbon's thickness is measured up and down, so the steep climbs of a squeezed season looked thinner.

## 2026-12-13 - No champion banners in the clubhouse Trophy Room

Owner: "Let's remove the player flags in the trophy room in the clubhouse." The clubhouse's Trophy Room shows the turntable without the cloth banners under it (TrophyTurntable banners={false}); the plaques below still name each season's champions. The classic /trophy-room page keeps its banners.

## 2026-12-13 - The trophy table clicks into place

Owner: the new spin is really smooth except the end, which looked horrible and choppy. The spring swung about 5 degrees past and crept back, so the last pictures (3 degrees apart) stepped one by one. The table now slows evenly and stops on the trophy while still moving at 120 degrees a second, like a detent clicking in: no swing past, no creep. One trophy takes about 0.6 s; quick taps still carry on in one run.
## 2026-12-13 - Clubhouse readability pass

Owner approved the UX audit's readability pass (findings 1-3). On a phone every word in the clubhouse is at least 12 px (sizes only, same fonts; the Bowl counters were 8 px), every control reaches 44 x 44 px to the finger through an invisible layer (nothing looks bigger; the Pick'em/Survivor switch no longer clips its halves so their layers are not clipped), and the Big Board marks each graded pick with a check or a cross beside its colour, with a check badge on winning logos. Held by test/visual/clubhouse-readability.visual.spec.ts (fails on the old code). Wording changes wait for the owner's OK on each word.
## 2026-12-13 - Commissioner figures on a digital display; Treasurer pools on one line

Owner: the Commissioner's split-flap numbers "look terrible with the split"; make them digital clock numbers, the Treasurer page too, and put the Treasurer's three pools on one line. Every Readout is now a fourteen-segment amber display behind dark glass (fourteen so words like READY and ON TIME can be spelled, not just digits), the unlit segments faintly there. The Treasurer try-out's three pool gauges sit side by side at every width.
## 2026-12-13 - A pulled pop-up moves as one piece

Owner: "The grab bar moves with the big board but not the trophies. Let's make sure we stay consistent with this." On an iPhone a pop-up whose list is long enough to scroll (the Trophy Room) also stretched that list past its top while the sheet came down, so the content slid further than the grab bar; a Big Board that fits did not. The Sheet now holds back the content's own scroll for any touch move that pulls the sheet (decided from the first move, the only one a browser lets be held), so every pop-up moves with its grab bar. Scrolling a long list is untouched.
## 2026-12-13 - Start at 0 counts exactly six weeks

Owner: held part-way between two stops, the 6 Wk view with Start at 0 said 12 wins over 6 weeks, "That never happened". The lines start at the earlier whole week (floor) but the names counted to the rounded far edge: seven weeks mid-way. The names now count the six weeks from where the lines start.
## 2026-12-13 - Commissioner and Treasurer drop down from the top of the clubhouse

Owner: the Commissioner and Treasurer selections should appear in the clubhouse by coming down from the top, not on a separate tab. Asked, the owner first chose only the wheel, then (same day) every spoke's page too: a spoke opens its page in the same drop-down, with "‹ Wheel" to go back (the Workshop's Lab still opens on its own); the Treasurer stays the sample try-out, for the Commissioner only, until it goes live for Steve. The Sheet gained `fromTop`: the mirror image of the bottom sheet (pinned to the top edge, handle at the bottom, pushed up and away, gives downward). In the clubhouse /admin opens the wheel as the commissioner pane (#commissioner); the pages go through a CommissionerInPlace context (useCommissionerGo) instead of the router and the name menu's new Treasurer item opens #treasurer; the classic pages still go to /admin.
## 2026-12-13 - The pop-up bounce stays, its switch goes

Owner: "The bounce is good, let's remove that option again too." The Commissioner's Pop-up bounce switch in the name menu (added 2026-12-12 to compare) is removed with its saved setting; pop-ups always open and settle with the bounce.
## 2026-12-13 - The Bowl Sheet glides onto a bowl

Owner (screen recording): the Bowl Sheet's settle onto a whole bowl "should show the movement back to the ending spot, not just instantly pop there". The settle was a fixed 200 ms ease-out cubic, which covers most of the way in its first few frames. It is now an ease-out quad lasting 280 ms plus 2.2 ms per pixel to go, at most 460 ms: it still starts at once (no air before it, 2026-12-06) and is seen travelling.
## 2026-12-13 - The chalkboard legend stays put

Owner (recording): "strange behavior from the legend". Sliding the 6 Wk view a week back and forth flipped the legend between one column and two (and the axis with it), because each week's lines got a fresh answer and one column came first. The legend now stays where it is, in its shape, while that spot is clear of the lines; when it is not, its own shape is tried first. snapshotLegendSpot takes the held spot.

## 2026-12-13 - The Constitution is the Rulebook; contents in two columns

Owner: call it the rulebook, not constitution, and make the table of contents more space efficient (two columns). The pop-up, the wall plate and the page heading say Rulebook / The Rulebook (internal names stay). The contents put Pick'em's three articles down the left and Survivor and the Bowl Pool beside them, once the card is 300 px wide or more (every phone); the right column is a little wider so "The Bowl Pool" keeps to one line.
## 2026-12-13 - Notifications opens already filled in

Owner: the Notifications pop-up was slow to appear. It waited for its code and then the player's profile read. The clubhouse now reads both ahead 3 s after the room is up (beside the chat and Trophy Room), and the profile read is kept for five minutes (updated on save), so the pop-up opens filled in.
## 2026-12-13 - The trophy table spins with weight

Owner: the Trophy Room spin is almost there but choppy and not satisfying to spin. The eased 1.5 s turn (slow start, slow end, where each 3-degree picture lingered) became a spring: a tap shoves the table, it reaches the next trophy in about half a second, swings about 5 degrees past and settles back within a second. A tap while it is turning adds a trophy to where it is heading and keeps its speed, so quick taps spin it round in one run. Top speed stays under 7 degrees a frame (the pedestal flutes). Arrows only, as before.
## 2026-12-13 - Tied players with a pick still open list first

Owner: when players are level on wins, the one with a pick still open this week sits higher, but it is still a tie for the place. Rows now carry openPicks (a count of this week's ungraded picks, never which games); Standings, the clubhouse leaderboard and the Big Board order by wins, then open picks, then name. Places are unchanged (level players share them). Past weeks on the Big Board have nothing open.
## 2026-12-13 - Slim fan blades

Owner: the fan blades looked translucent. Test renders showed it was not reflections or shadows (both off looked the same) but the wide pleated blades overlapping one another, the pleats running on across the edge. The owner approved slimmer blades (half-width 0.36, was 0.47); every room picture re-rendered.

## 2026-12-13 - Commissioner plate buttons drop under a long name on phones

Owner screenshot: on /admin/players the "Clubhouse for everyone · Off" name was squeezed by Follow Aug 1 + Open to everyone until its words spilled over the buttons. Plate heads now wrap: name and buttons share a line when they fit, otherwise the buttons take their own line under the name and fill it evenly. Phone test added for the switch set by hand (two buttons).
## 2026-12-13 - Ticket: no "No picks" label under a final score

Owner: drop the NO PICKS label. A final side nobody picked shows its score alone (Pick'em and Bowl tickets).
## 2026-12-13 - Snapshot legend moves with the lines, never covers them; 6 Wk slides glide

Owner: the legend's move lagged the lines; the two-column legend still covered lines; sliding the 6 Wk weeks should glide like the switches. The chart now works out the legend's spot from where the lines are heading (not read off the screen after they settle), so the legend moves the moment the lines do, over the same 0.42 s. When no spot is clear in one or two columns, the axis adds room a win at a time (over the leader, or under the lowest line when it does not start at zero), up to half as much again; only then does it fall back to the least-covered spot. Sliding the 6 Wk view glides the lines to their new heights (Start at 0 re-counts as it slides).
## 2026-12-13 - No Standings / Slate / Bowls tabs on Commissioner pages

Owner: the tab row should not show in Commissioner mode; the masthead (Joe Barr Memorial · Lead Pipe Locks) is the way back home. The tabs are hidden on /admin pages at every width (on phones the sticky row is gone); the masthead keeps linking home (the clubhouse when the switch is up).

## 2026-12-13 — Start at 0 sits closer to the All / 6 Wk switch

Owner: the chalkboard's Start at 0 toggle should sit slightly closer to the switch. The gap is 12px (was 24px).
## 2026-12-13 — An app left open picks up a new build when it comes back

The owner's phone showed the room ticker's bowls overlapping their lines, and the Season Snapshot with sharp bends, after the fixes for both were live (#1079, #1082): the installed app had stayed open since before those deploys. An iPhone home-screen app keeps the page it loaded, and the clubhouse is one page with no navigations, so Next's deployment-id reload never fires. Every API answer now carries `X-App-Release` (the build's id). When the room is read on coming back to the app, or on a pull-down refresh with no pop-up open, a newer live build loads the page fresh, once per build (`src/lib/app-release.js`). It never reloads under an open pop-up, so picks not yet sent are never lost.
## 2026-12-13 - Season Snapshot lines glide when a switch changes the chart

Owner: switching All / 6 Wk, Start at 0 or who is shown should move the lines in place, not redraw them. Each line now glides from where it was to its new place over 0.42 s (week lines slide with them); a line that joins fades in, one that leaves fades out as it goes. The left-to-right draw plays only for the first chart; switching Pick'em/Bowl or Season/Playoffs afterwards fades the new chart in. Reduced motion: no glide.

## 2026-12-13 — The chalkboard's legend keeps off the lines

The owner showed the 6 Wk view with the legend over several lines and asked for a more dynamic legend; folding it away to its tab was tried and turned down ("we still need it"). Each time the chart settles, the legend now takes the first corner of the plot no line runs through (top left, top right, bottom right, bottom left), else the open spot with the most room around it. When one tall column finds no room anywhere it goes to two short columns, placed wherever it covers the least line. It never hides, and while the player list is open it sits in the top left as before. Placement is `snapshotLegendSpot` in `src/lib/season-snapshot-chart.js`, unit-tested; the component samples the drawn lines on screen.

## 2026-12-12 — The chalkboard's Season Snapshot lines really round their bends

The owner asked about the corner smoothing on the snapshot. The rounded bends added for the clubhouse in #864 never drew: the chart paints each line a week at a time, and a one-week piece has no bend to round, so every piece stayed straight. Each piece now carries the slope its line has at either end, worked out over the player's whole run of weeks (the same Fritsch-Carlson rounding as before, so a curve never swings past a score nobody had), and the pieces meet on one curve. The classic Pad keeps its straight lines.
## 2026-12-12 — Bowls list the favorite first on the clubhouse ticket and ticker

The owner asked what order the bowl teams are in and said the favorite should go first. The Bowl Sheet and the classic Bowl Card already listed the favorite first, but the clubhouse Bowl ticket and the room ticker went away then home, which means little at a neutral-site bowl. Both now put the favorite first; a pick'em keeps the away team first. The Pick'em Big Board and NFL ticker games stay away @ home.

## 2026-12-12 — A Pop-up bounce switch for the Commissioner

The owner was not sold on the carry past rest (#1073, #1074) and asked to toggle it off to compare. The Commissioner's name menu has
"Pop-up bounce: On/Off", kept per device in localStorage (`pickem-bounce`). Off, a throw settles with the plain launch spring (only a hair
past) and a pop-up opens on --spring-launch (`html[data-bounce="off"]`). The stretch past the top (#1078) is unchanged. Players never see
the switch and always get the default (on).

## 2026-12-12 — A refused sign-in stops at the PIN page, never bounces

The owner's installed app flipped between the loading football and the PIN page on its own after opening Notifications (screen recording,
7:08 PM PT). A page the server refused sent the phone to the PIN page, and the PIN page, finding a saved sign-in it could still use,
sent it straight back. Now every `SessionUnavailableError` leaves a note (when, and why) in localStorage; a PIN page that finds a note
under two minutes old signs the saved session out on this phone, shows the reason in place of its intro line, and waits for the PIN. A
PIN that signs in clears the note. Covered by test/auth-session.test.mjs and a browser test in account.visual.spec.ts that fails on the
old code. What the server refused on the owner's phone is still unknown; the reason line on the PIN page will say which refusal it was.

## 2026-12-12 — A pop-up pushed up past its rest gives, like an iPhone sheet

Owner: the pop-ups' springiness was not satisfying to play with; a player should be able to drag one up past where it lands, as Apple's sheets do. Pushed up from content with nothing more to scroll to (or from the handle or heading), the pop-up now follows the finger on the iPhone's rubber band, (1 - 1 / (x × 0.55 / 140 + 1)) × 140: about 40px for the first 100px of finger, 60px for 200, never past 140. Let go, it settles back down on a smooth spring (ratio 1, stiffness 380) starting at the finger's speed. A long list with more below still scrolls instead. A pop-up caught mid-move, above or below its rest, is taken up from where it is. Phone pop-ups in the clubhouse float above the bottom edge, so no gap opens under a stretch.

## 2026-12-12 — Built for every size: three sizes, and the ticket by its own width

Owner: the ticket stretched across a small laptop window (about 870px, a 1302px screenshot at 150% scaling) with its picks spread far apart; build for every format, with plain general rules. Rules agreed: three sizes only (phone under 600px, middle 600 to 1023, desktop 1024 and up); only a phone runs edge to edge, wider screens keep each piece at its natural width, centred; pieces size from their own space (container queries); text never overlaps or wraps by surprise; test the middle at 820px. Done: the ticket floats, centred, from 600px (was 900); its places lay out by the ticket's own width (the dock is container 'ticket': upright under 512px, on their side from 512, a five- or six-game round keeps to logos and lines under 900px so no matchup is cut); a pick's lamp sits clear of the words beside it (gap 14px open, 12px tucked; 6px tucked for six-game rounds); the site bar stays on one line under 1024px (closer links, no wrap, the account just the name); the Trophy Room and Big Board middle layout from 600 (was 768) and the Bowl claim ticket from 600 (was 640). Left as they are: the small-phone fit rules (380, 480) and the larger-text rules (340, 280, 220), which are squeeze fallbacks inside the phone size, and the room picture's switch at 900 (picture shape). Tests: tablet-820 joins the clubhouse sizes; at 820 the ticket must float centred at its natural width with no words cut and no lamp over words, and the bar on one line.
## 2026-12-12 — Only main and preview/ branches start a Vercel deployment

The Hobby plan's 100 deployments a day ran out twice on 2026-12-12 and held back two production deploys (#1069 and #1071 in the afternoon, #1076 that night). Pushes to every branch were starting a deployment that the Ignored Build Step then cancelled, and those cancelled ones counted: 100 deployment records from 06:42 to 00:05 UTC. vercel.json now sets git.deploymentEnabled to { "**": false, main: true, "preview/**": true } (a branch matching any true rule deploys), so a pull request's own branch, its baselines commit and its Run checks commit start no deployment at all. Working rule: pull requests use plain branch names; a preview/ copy is pushed once, only when the owner wants to try something on a phone.

## 2026-12-12 — Pop-ups open with the same bounce

Owner: add the same bounce when opening pop-ups. A clubhouse pop-up now rises fast, carries 3% of its rise past where it rests (about 18px on a tall pop-up, 10px on a short one), slowing evenly to a stop there, then springs home on the throw's spring (stiffness 700, ratio .55): about 0.47 s all told. One shared drawBounce in src/lib/springs.ts draws both the throw and the opening; the CSS copy (--spring-open) is checked against it in the room visual test. With reduced motion asked for, no animation.
## 2026-12-12 — Ticker bowls: only for Bowl Pool players, and no overlap

Owner: on the room's ticker a bowl's school ran over its line and its kickoff wrapped; and a player not in the Bowl Pool does not care about bowls. Bowls now join the ticker only for a player in the Bowl Pool (bowlTickerGames returns none otherwise). A bowl card has no logo, so its school now takes the logo's place (columns 1fr auto) instead of squeezing into the 22px logo column; its kickoff stays on one line, the bowl's name cut short with an ellipsis first and the day and time always whole (tighter spacing, thin spaces round the dot, so a short name like SALUTE fits whole). The test measures the letters, not their boxes, and fails on the old layout.

## 2026-12-12 — A pop-up thrown back up bounces past its rest

Owner: a pop-up thrown back up (the Big Board, say) slammed to a dead stop where it rests; it should carry past by how hard it was thrown and spring quickly back. The spring back had been clipped 2% past rest, which a firm throw hit at full speed. Now a throw faster than 0.4 px/ms carries past rest by 36 × tanh(speed / 2.2) px (about 10px easy, 21px firm, never past 36px), slowing evenly from the finger's speed to a stop at the peak, then springs home (stiffness 700, ratio .55: one small dip, settled in under 0.6 s all told). Let go gently, it settles on the launch spring as before. The floating Big Board and Survivor leave no gap at the peak; the paper pop-ups still reach the bottom.

## 2026-12-12 — Springs that launch, and pop-ups with momentum

Owner: the movements felt choppy, not smooth, after the springs went live; and build the momentum for the pop-ups. Measured: the first springs started from a standstill (at a tenth of their time 21% of the way, where the old pop-up curve was at 49%), so a pop-up hung for a moment and then surged. Every spring now launches with speed and only settles softly (src/lib/springs.ts draws them; a unit test keeps the CSS copies in step): launch (ratio .85, stiffness 350, launched at 14/s; 0.38 s, 1% past) for pop-ups, the save bar, the Notifications folds and the ticket following a pull; snap (ratio .65, stiffness 700, launched at 18/s; 0.36 s, about 10% past) for knobs, switches, the forfeit thumb and the ticket's arrow. The ticket's fold changes its height, the heaviest movement for a phone, so it went back to its old 0.42 s curve; the season picker went back to its quick .18 s. Frame timing under a 6x slower processor showed no cost from the smooth corners or the backdrop blur. Momentum: a pop-up's pull measures the finger's speed over its last 50 ms; a quick flick down puts it away even from a short pull and the slide keeps the flick's speed; a slower pull springs back starting at the finger's speed; a pull thrown back up stays; a pop-up springing back or sliding away (after a pull) can be caught and follows the finger from where it is.

## 2026-12-12 — The Bowl Pool heading on one grid

Owner: be a tad more space efficient with the Bowl Pool header; then, on the tighter version, it still looked sloppy: spacing, orientation and alignment should feel thoughtful, not patchworked together. The heading is now two rows on one grid: the title level with the dial, then the figures in groups that all look alike, each with a gold label over it (Your picks, Bowls, First kickoff in), a navy flip tile for each figure and a small label under each tile. Left edges line up (title, Your picks) and right edges line up (dial, countdown). With larger text the countdown takes its own row on the same left edge. On a phone the heading with the countdown goes from 143px to about 113px.

## 2026-12-12 — The clubhouse moves on springs

The owner saw a video on why springs feel alive and flat easing feels cheap. The clubhouse's pieces now move on two springs drawn as CSS linear() curves sampled from a damped spring (src/lib/springs.ts): a settle spring (ratio .82, about half a second, 1% past the mark) for pop-ups rising, a pop-up springing back after a short drag, the ticket folding and following a pull, the save bar, the season picker and the Notifications folds; and a bounce spring (ratio .55, about 13% past) for small things: the segment and filter knobs, the switch knobs, the forfeit slider's thumb coming home and the ticket's arrow. The pop-up tabs now change at once, as they are tapped too often to animate (the Picks / Sheet chips already did). With reduced motion nothing springs; a browser without linear() keeps the old curves. Closing a pop-up stays a quick slide down. Carrying a flick's speed into the slide (the video's momentum point) is left for later, if the owner likes the feel.

## 2026-12-12 — Smooth corners all around the clubhouse

The owner saw a video on Apple's corners: a plain CSS rounded corner switches from straight to curved all at once, Apple's eases into the bend. Every curve in the clubhouse (and its sign-in door) now uses corner-shape: superellipse(1.4). Safari's engine supports it (checked on WebKit 27.2); a browser without it keeps plain round corners. The video's second point, nested corners with an even gap (inner radius = outer radius minus the gap), was measured on every pop-up: the clubhouse already follows it, nothing to change.

## 2026-12-12 — The Bowl Pool countdown sits under the dial

Owner: the countdown needs to go below the dial. The clubhouse Bowl Pool heading is now two columns: the title over your pick counts on the left, the dial over the First kickoff in tiles on the right. With larger text (340 wide and under) the counts take the full width and the countdown drops to a row of its own, still on the right under the dial.

## 2026-12-12 — Vercel CPU estimate recalibrated to 1h 41m

The owner read Vercel's Usage page: Fluid Active CPU 1h 41m of 4h for the last 30 days (down from 2h 55m on 2026-10-23). The Health page's estimate now matches it: the background jobs use today's cron cadence (watchdog every 15 minutes, email schedule every 30), and each active player costs 7.3 CPU seconds a day (was 18.3), taking the pool's usual 11 players. Functions Storage read 3.18 GB of 10 GB; that estimate is left alone (it needs the deployment count, which the Health page reads itself).
## 2026-12-12 — Never stuck on the loading football

The owner signed in on an iPhone and the clubhouse's loading football spun forever (the header's name never came either). Production answered normally, so a request on the phone had stalled: nothing the page waited on had a time limit, and the clubhouse's account check and room read had no second try. Now every read through fetchWithSession gives up after 15 seconds and reading the saved sign-in after 10 (neither ever counts as signed out); the clubhouse asks for the account again (1, 3, 6 seconds) and reads the room again (1, 4 seconds) by itself, then says it could not load with a Try again button. A failed account read no longer counts as "not let in" (it used to switch the clubhouse off on that device and send the player to the Standings).

## 2026-12-12 — The 24-team playoff's second round matches ESPN by name, like the first

The yearly ESPN schedule pull matches our Bowl Pool rows to ESPN's games by name; the first round's campus games already shared one name ("CFP First Round"), the second round (new with the 24-team playoff in 2027) did not, so a second-round row not yet linked to ESPN would have been added again. Both rounds now reduce to one shared name, the closest kickoff picking the game. Layouts checked with a full 2027-28 bracket (23 playoff games, 16 on campus, plus 18 bowls) in the clubhouse Bowl Pool, phone and desktop: picks and sheet hold up, each campus game told apart by its city.

## 2026-12-12 — The clubhouse opens itself on August 1, 2027 (audit O2)

The clubhouse now opens to every player by itself at 3 AM Eastern on August 1, 2027, the way the Bowl Pool opens on its day; nobody has to remember to flip the switch. The Commissioner's switch on the Players page stays as an override: Open to everyone opens it early, Close to everyone holds it closed even after the date, and Follow Aug 1 hands it back to the date. The stored setting is now null for "follow the date" (the migration turns the never-used "off" into that). No email or phone alert goes out when it opens (owner, 2026-12-11). The date and the rule live in src/lib/clubhouse-opens.js.

## 2026-12-12 — The clubhouse between seasons: the final, and the season to come (audit O1)

The off-season (graded Super Bowl to August 1) and the preseason (Week 1 still upcoming) each get their own room, from mockups the owner approved. Off-season: your ticket becomes the season's final ("2026 season / FINAL", the champions of Pick'em, Survivor and the Bowl Pool on gold medals, taken from the titles the Standings already carry), and its stub opens the Trophy Room; the Big Board reads "2026 · FINAL" with the champion on top, and the lines board says SEE YOU IN SEPTEMBER. Preseason: the ticket is headed "2027 · Week 1", and before the schedule is in it still shows its places waiting (Soon); the Big Board waits on the kickoff day, no places or arrows yet. In season nothing changes. The logic lives in src/lib/clubhouse-season.js.

## 2026-12-12 — The classic Slate within reach (audit A4)

- A team's name was 13 tall (36 to the finger with its unseen edge); the edge now reaches 1rem above and below, 45 tall. The x that takes a pick off the receipt (10 tall) gets an unseen edge to 44. The week list is 44 tall (was 32).
- FULL TICKET sits between the receipt's title and Submit; padding with a matching negative margin (its words and place unchanged) takes it from 15 to 33 tall to the finger, as much as the receipt allows. Submit stays 26 tall: it clips its own stamp art, and 26 passes the 24 floor.
- Held by `test/visual/slate-reach.visual.spec.ts`.
## 2026-12-12 — Easy to read and easy to reach: contrast and tap sizes (audit A2 + A3)

- **Contrast (A2):** "OUT" and the names of players who are out, on the Big Board and the Survivor table, go from 2.8 and 3.4:1 to 5.4:1 (cream at 55%, by day and night; still dimmed, not crossed off). The classic pages: struck-through Survivor names use slate-600 (6.3:1), and the day teal of official lines and the Slate's labels goes from #008c82 / #00756e to #00736b (4.5:1 or better on every day paper; night unchanged).
- **Tap sizes (A3):** the day/night button, the OPEN sign, "Tuck your ticket away", the ticket's Pick'em | Survivor halves and the Bowl Pool's Picks | Sheet are each 44 tall to the finger through an unseen edge; nothing looks bigger. The notification switches already were (the whole row is the switch). The sheet's thin pull handle stays: a sheet also closes by a tap above it or a drag. Held by `test/visual/clubhouse-reach-and-read.visual.spec.ts`.
## 2026-12-12 — Larger text: the clubhouse keeps every word whole (audit A1)

- iPhone Larger Text lays the clubhouse out 320 wide; Safari text zoom 150% about 260 and 200% about 195. Names on the Big Board were cut ("CONNO"), headings ran together, the ticket's teams ran into their lines, and at 260 the tabs and room plates collided.
- `src/styles/84-clubhouse-larger-text.css` holds every rule, only at 340 and under (with steps at 280 and 220), so usual phones and desktops are unchanged. Big Board: a pick's line under its team; 3-pick weeks, playoff rounds and anything at 280 or under put each player on two lines (name over picks, the headings read aloud only). Ticket: team over line. Tabs two rows at 280. Bowl names may wrap here (at usual sizes they still never wrap). Trophy Room plaques two to a row.
- At 200% (195) the board and ticket are usable but tight; the Big Board drops its bar to your ticket (the Ticket tab is the same) and the room's ticket shows logos only. Held by `test/visual/clubhouse-larger-text.visual.spec.ts` (no cut words at 320 and 260 in a regular week, a 3-pick week, the Wild Card round and the Bowl Pool, plus six pictures).
## 2026-12-11 — After-deploy check failures reach the owner; every job fits Vercel's limit (audit items 4 and 5)

- **Item 4:** the after-deploy production check runs as vercel[bot], so GitHub's failure email reached nobody. A failed run now opens one issue, "Production check failed after deploy" (or comments on it if it is still open); issue notifications reach the owner.
- **Item 5:** on Vercel Hobby a function is stopped at 300 seconds, but four jobs (reminders, reminder schedule, season bootstrap, schedule refresh) had a 540-second deadline and a 600-second lease, and no route set `maxDuration`. Every route that runs a leased job now sets `maxDuration = 300`, and those four jobs have a 270-second deadline and a 300-second lease, like the score worker. Everything they do is safe to repeat, so a run that needs longer stops itself, records it, and the next run carries on.
## 2026-12-11 — The yearly logo refresh: records its pictures, can't miss its day, and waits for a person on a big change (audit items 1, 2, 3, 8)

- **Item 1:** the pictures job runs in the Playwright container, whose `sh` has no `pipefail`, so the Dec 4 run never committed its pictures. That job now runs its steps in bash.
- **Item 2:** GitHub starts scheduled jobs hours late (or not at all), and the refresh read the day from the runner's UTC clock, so a late Friday or July 31 run did nothing. It now wakes every day of a two-week window (Nov 30 - Dec 13, Jul 28 - Aug 10), works out the date in Eastern time (`scripts/logo-refresh-window.mjs`), and runs once the first day has come if this year's refresh hasn't happened: a finished run leaves the tag `logo-refresh-<kind>-<year>`, and a logo pull request from this year also counts.
- **Item 3:** the self-merge now waits for the Commissioner, with a note saying why, when a logo is new, when a logo changed a lot (difference over 30 on the 0-255 scale; under 6 counts as the same), or when a bowl refresh re-recorded a picture of a screen with no Bowl logo.
- **Item 8:** the routine calendar now says the logo refresh does August and December by itself; the keepalive comment says two days, as the backup monitor does.
- **Item 9** (the site address typed into about 8 jobs): no change now, as the audit says; only matters if the address changes.

## 2026-12-11 — Bowl ticket header counts down to the first bowl

- **Owner's choice:** the countdown as a line under the title (option A), in option B's flip-clock tiles, keeping the dial but a little simpler; it counts to the first game only and then disappears.
- **Decision:** `bowlTicketView` gives `firstKickoffAt` (the first non-cancelled bowl's kickoff, only while its time is set and still ahead). The header shows "First kickoff in" over days / hours / minutes tiles, ticking every 15 seconds and gone at kickoff. The header's dial keeps its quarter ticks and drops the small ones.
## 2026-12-11 — ESPN's NFL scoreboard read a day at a time

- **Owner's report:** Health's "Warnings this week" showed "ESPN could not be read for postponed or cancelled NFL games" x428.
- **Cause:** ESPN's scoreboard stopped answering a range of dates (`dates=YYYYMMDD-YYYYMMDD` now returns 400 "Failed to get events endpoint"). The postponed/cancelled check failed every 30 minutes, and the finals comparison (score corrections), which runs after it, never ran.
- **Decision:** `readEspnScoreboard` asks for each Eastern day from the earliest kickoff to the latest (ESPN files a game under its Eastern date) and joins them, each game once; any refused day still fails the read so the warning stays honest. Both checks use it. Checked live against Week 15 (15 games). The two one-off "answered slowly" health warnings need nothing.
## 2026-12-11 — Weekly Commissioner note redesigned

- **Owner's choice:** build the redesign as shown (2026-12-09 mockup).
- **Decision:** the Tuesday email is dark and phone-width: the verdict and one line under it, then Last week (lines, finals, grading, recap, incidents), Worked around (each warning by name with how often it was seen, the five most seen, the rest counted), Coming up (the next week's games and first kickoff; the Bowl Pool's players and first bowl while its window is open) and Accounts (odds credits, free limits, waiting on you), and the gold Desk button. A figure that needs a look is amber with "!"; one that could not be read says so in grey. The phone notification and the plain-text email are unchanged.
## 2026-12-11 — Bowl Pool ready for the 24-team playoff (rounds)

- **Owner's request:** do the 24-team CFP work now (from the 2027 season: 8 first-round and 8 second-round games on campus, 4 quarterfinals, 2 semifinals, the title game).
- **Decision:** a "Second Round" everywhere a round is named (ESPN's headline, the schedule pull's new rows "CFP Second Round", the CFP pennant, and by kickoff order when ESPN marks a game as the playoff's without naming its round: more than 14 such games means the eight before the quarterfinals are the second round). The quarterfinal and semifinal hosts rotate, so from the 2027 season the round ESPN gives rides on the bowl's name ("Fiesta (QF)") and the fixed list of hosts applies only to games before July 2027. A host's logo and the ticket's name ignore the "(QF)". **Opening day (owner, 2026-12-11: "day after bracket"):** the Bowl Pool opens at 3 AM Eastern on the Monday after Selection Sunday (the first Saturday of December + 2: December 7 in 2026 as before, December 6 in 2027), with the opening email and chat note at 9 AM that day; the nav tab's inline script, the room's bowl season and the Commissioner's schedule lock follow the same rule (`bowlOpeningDay`).
- **24-team layout check (2026-12-11):** a probe season of 44 games (8 First Round, 8 Second Round, 4 QF, 2 SF, the title game and 21 bowls) rendered on the clubhouse Bowl ticket and Bowl sheet, phone and desktop: every round labelled, the sheet scrolls all 44 columns, the tiebreaker stays on the title game. One fix: the sheet headed a bowl with its sponsor's "presented by" tail ("Rose Bowl Game presented by Prudential (SF)" took five lines); it now drops it, as the ticket does.
## 2026-12-11 — Snapshot "Start at 0": the names count the stretch

- **Owner's choice:** with Start at 0 on, the names list shows each player's wins in the six-week stretch (recommended option).
- **Decision:** the chart reports each player's total at the stretch's last whole week, counted from zero, and the legend and the picker list show those (and sort by them) while Start at 0 is on in 6 Wk; off, or in All, they show the season's totals as before.
## 2026-12-11 — A game with no line waits between paid asks (audit D1)

- **Problem:** a game with no DraftKings line after its lock time was asked for every minute until kickoff, one Odds credit each (about 300 to 740 credits for one game, against 500 a month).
- **Decision (owner said go, 2026-12-11):** each such game waits 1, 5, 15, then 30 minutes between paid asks, and is asked at most 16 times (`line-lock-backoff.js`). A run that asks records the missing games' ids and `needsAttention`; a run that only waits spends nothing and records nothing. The watchdog's missed-lock alert and the Commissioner's Game day line are unchanged.
## 2026-12-11 — The backup line may be up to 30 hours old (audit D2)

- **Problem:** a game off the board at both the 7 AM snapshot and the 8 AM lock had a newest saved line from 7 AM the day before: 25 hours old, refused by the 24-hour rule, so the backup line failed in exactly the case it exists for.
- **Decision (owner said go, 2026-12-11):** a saved line up to 30 hours old may lock as the official line. No extra snapshot (no extra credits). The Commissioner can still change it on Game day.
## 2026-12-11 — A critical alert still open is sent again (audit D3)

- **Problem:** each watchdog incident sent one email and one phone notification, then nothing until it cleared and came back. A missed line at 8:15 on a Sunday, or finals stuck at night, was one message that was easy to miss.
- **Decision (owner said go, 2026-12-11):** a critical incident still open is sent again 1 hour and 3 hours after its first alert, marked "still needs you" (email subject and phone title), with its own phone tag so it sounds instead of silently replacing the first. Warnings stay one message. A reminder that fails is raised as a warning and not retried; the next one still comes.
## 2026-12-11 — Off-season mode (automation audit item 6)

- **Owner:** "do off-season mode" (from Super Bowl Monday to August 1, everything ramps down).
- **Decision:**
  - The watchdog still runs every 15 minutes in season; in the off-season (`season_phase()`) only the run on the hour calls Vercel (about 4,300 calls February to July instead of about 17,000).
  - Its public heartbeat (/api/health/automation) allows 75 minutes instead of 35 in the off-season, so the uptime monitor needs no change and raises no false alarm.
  - The game-day health probes (lines, recap, week handoff, settlement, the worker probes) keep a healthy answer at the edge for 6 hours in the off-season, so the uptime monitor's checks rarely reach Vercel. From August to January they never ask the database which phase it is.
  - Unchanged: the database-gated jobs (already idle off-season at no Vercel cost), the Bowl Pool window, the August bootstrap, and the GitHub jobs (backup, rehearsals, smoke, keepalives): they run on GitHub for free and the daily backup is the safety net, so it stays daily.
## 2026-12-11 — No more held or failed runs after a screenshot recording (audit item 7)

- **Problem:** the screenshot workflow's own commit started pull-request runs as its bot; GitHub held them as "action required" or failed them with no jobs, so the Actions list showed red that was not real.
- **Decision:** that commit says `[skip ci]`, so it starts no runs of its own; the workflow's next step already starts Application quality and Isolated integration on it, and the branch's own "Run checks" commit runs everything as before.
## 2026-12-11 — Clubhouse small text, second pass

- **Owner:** "do the small text pass". The first pass (#1006, 2026-12-05) left nothing under 11px in the clubhouse but the shared header line and the chart axis.
- **Re-measured** every clubhouse room and sheet in a browser, phone and desktop, with the Bowl Pool live. One new gap: the Trophy Room's table headings were 9.6px on a desktop (11px on a phone). They are now 11px at every width; they still fit on one line.

## 2026-12-09 — Clubhouse Forfeit: slide to confirm

- **Owner's ask:** a slide-to-confirm for forfeiting in the clubhouse.
- **Decision:** in the clubhouse ticket, "Forfeit?" opens the warning and a red "Slide to forfeit" bar. The thumb must travel the whole way; let go early and it springs back. Arrow keys and End move it for keyboard users. The classic Slate keeps its three questions.
- **Why:** a drag the whole way across can't happen by a stray tap, and it is one deliberate action instead of two more questions.
## 2026-12-09 — Bowl ticket: even colour bars, long names that fit

- **Owner's report:** the team colours on the clubhouse Bowl picks were not all the same size; "Northwestern" ran into its spread and the "C" of "C Michigan" sat on a line of its own.
- **Decision:** every school's bar is 6px, its two colours in equal halves (one solid colour when the school has only one). A one- or two-letter first word stays with the next word, and a name with a word of ten letters or more is set smaller, sized to the box, so it never runs under the spread.
- **Why:** same-size bars read as a set; names stay whole and readable at phone width.
## 2026-12-09 — Bowl picks: (QF) and (SF) by one shared rule

- **Owner's report:** the picks page didn't show the SF/QF designations.
- **Cause:** the classic Bowl Pool picks page looked for "quarter" or "semi" in a game's key or name; synced games are keyed by ESPN's id and named for the bowl ("Fiesta Bowl"), so it never found one. The clubhouse Picks tab relied only on ESPN's playoff flag, while the Sheet also fell back to the bowl's name.
- **Decision:** both pages use `cfpRounds`: a round the game names, else ESPN's playoff flag by kickoff order, else the Bowl Card's (QF) or (SF) from the bowl's own name. Picks, Sheet, Bowl Card and the classic page now agree.
## 2026-12-09 — Clubhouse devices open straight into the clubhouse (no classic flash)

- **Owner's report:** opening the site with the clubhouse switch up sometimes showed the classic page headings while it loaded.
- **Cause:** "/" drew the classic Standings, and only after the page's code had loaded did it move to /clubhouse.
- **Decision:** the inline head script (which already marks a clubhouse device before the first paint) now sends "/" to /clubhouse (keeping any #hash) and the Bowl Pool's page without ?season= to /clubhouse#bowl, before anything is drawn. The in-app redirect stays as a back-up.
## 2026-12-09 — Season Snapshot 6 Wk: Start at 0 (clubhouse)

- **Owner's ask:** in the clubhouse 6-week view, a pop-up option like the ticket's Pool action that sets everyone to zero at the start of the six-week stretch.
- **Decision:** on the chalkboard, choosing 6 Wk shows a small "Start at 0" switch (the Pool action toggle, in chalk) to the left of All / 6 Wk, so the All / 6 Wk switch never moves when it appears. On, every line counts from zero at the stretch's first whole week and follows the stretch as the rail moves it. Off by default, not remembered; All and the playoff chart never show it. The name list keeps the season totals.
- **Why:** shows who has won the most in those six weeks without changing anyone's record.
## 2026-12-09 — Players page: even name chips

- **Owner's report:** the name boxes under One player on the Commissioner's Players page were misshapen (tall, uneven, names at the top).
- **Decision:** that list is a grid of equal chips with each name centred; every choice chip now centres its label top to bottom, however large a phone sets its text.
## 2026-12-09 — Commissioner figures on the Bowl Card's split-flap cards

- **Owner's report:** the number flaps across the Commissioner pages were sloppy; the classic Bowl view's tiles are the example to follow.
- **Decision:** `Readout` now builds every figure from the Bowl Card's split-flap card (`bowl-flap`: top and bottom halves, the seam, the board's round O for zero) in the desk's amber on near-black. Every letter and digit sits on a card of one size, punctuation on a narrow card, a dash (a PIN not set) on a full card; words stay whole and wrap only between words; values over six characters use smaller cards so they fit a half-width gauge on a phone. The Lab's Treasurer uses the same Readout. The cards stand still (no spin-in).
## 2026-12-09 — The ticket's arrow shows where it is; room labels stay clear of it

- **Owner's report:** on a desktop the whole ticket covered the Bowl Pool plate on the poker table; the ticket's top-left corner left a sloppy gap under the arrow tab; and the arrow should turn as the ticket is pulled, straight up when whole and straight down when tucked.
- **Decision:** the arrow now points up on a whole ticket and down on a tucked one, and while the ticket is pulled it turns with the pull, all the way over at the point where letting go will fold it (it springs back with the ticket if let go short). Any room label the ticket would cover is measured and stepped up until it sits just above the arrow tab, at every window size, and steps back down when the ticket is tucked. On a desktop the ticket's top-left corner is square where the tab stands on it.
## 2026-12-09 — The Trophy Room sits centred under its handle on a desktop

- **Owner's report:** on a desktop the Trophy Room was not centred; the drag bar above it sat to the right of the trophies.
- **Decision:** the Trophy Room's scrolling shelf keeps the same room on its left as its scrollbar takes on its right (a gutter on both edges in place of a right-only padding), so the trophies, banners and plaques are centred under the handle at every desktop width. Phones are unchanged (no scrollbar, no gutter).
## 2026-12-09 — Moderator notes in the chat when the Bowl Pool opens and with two days left to join

- **Owner's request:** a mod message in the chat when the Bowl Pool is open and when there are 48 hours left to enter.
- **Decision:** the Bowl email job (every 15 minutes) also posts two Commissioner moderator notes in the season's pool chat, once each by announcement key: "The Bowl Pool is open" from the opening morning, and "Two days left to join the Bowl Pool" 48 hours before the first kickoff (not once the last day has begun, which the last call covers). Plain facts only: the first game and when entry closes. Nothing posts once a game has kicked off. A failed post never stops the emails. The opening note, already past due this season, posts on the first run after this ships.
## 2026-12-11 — Bowl pennants become swallowtails

- **Owner's choice:** build the revised swallowtail (2026-12-09 mockup: no pole, no patch behind the logo, the border the bowl's second colour all the way round, even on the tail).
- **Decision:** `BowlLogoFlag` draws a swallowtail of the bowl's cloth with folds and felt light, a 7-wide border stroke in the hoist colour clipped to the cloth (3.5 wide everywhere, the tail's points included), a fine dark edge, and the logo sewn on with a faint shadow. The cream patch, the pole, the stitching and the medallion rim are gone. Las Vegas keeps its optical lift, rescaled to the new logo box.

## 2026-12-09 — The Las Vegas Bowl's logo looks centred on its pennant

- **Owner's report:** the Las Vegas Bowl logo did not look vertically centred on its pennant.
- **Decision:** a logo whose weight sits low (a thin flourish on top, a heavy plate below) is given an optical fit: lifted and drawn a touch smaller (`OPTICAL_FIT` in `bowl-ticket-marks.tsx`). Only Las Vegas has one; measured across every bowl logo it is among the most bottom-heavy. Every other logo keeps its box.
## 2026-12-09 — Bowl logos lose trademark marks that stand apart from them

- **Owner's request:** get rid of obvious isolated copyright/trademark marks on the bowl logos, as part of the yearly logo clean-up.
- **Decision:** `fit-bowl-logos.mjs` clears, on every run, a small mark (®, ™, ©) standing apart from the logo: a tiny piece (or two or three close together), with a clear gap round it, at most two per logo (more is small lettering and nothing is cleared). A mark on the logo's own artwork (Alamo, Holiday, Allstate) stays. This year it cleared three: Citrus's ™, Rose's ® and the ™ under Sugar's trophy. Each cleared mark is logged so the yearly refresh can check it; `keepMarks` opts a logo out.

## 2026-12-07 — Bowl lines: already-saved lines get the half point at the next run

- **Owner's report:** after the half-point fix, the Bowl Pool still showed whole-number spreads (Tulsa 7, Fresno 6, UConn 3).
- **Cause:** those lines came from the early-line backup and were saved before the rule reached them; the sync only re-saves a backup line inside its two-hour read hours, so they waited.
- **Decision:** every sync run checks the preliminary (not yet locked) lines and sets each one's pool spread to the rule's number for its own provider number. A locked line is official and is never touched; the provider's own number is kept as it was.
- **Why safe:** no extra provider calls; at most one small read and a write per line that is wrong, none once all are right.

## 2026-12-07 — Early-line backup: read every two hours, and say what it finds

- **Owner's report:** hours after the backup went in, the bowls still showed no spreads.
- **What I could and could not see:** ESPN still had lines for only the four first-round games. The backup's three daily reads (7 AM, 1 PM,
  7 PM) left long gaps, and nothing said whether a read had worked, so "no lines" looked the same whether the key, CollegeFootballData, or
  the timing was the cause.
- **Decision:** the backup is read every two hours from 7 AM to 9 PM Eastern (eight calls a day at most, and only while a bowl lacks an ESPN
  line, so it stays inside the free key's allowance). A read that fails, and bowls that neither source has a line for, are raised as
  operational warnings, so Commissioner → Automation shows which it is.
- **Check:** unit and sync tests for the hours and for both warnings.

## 2026-12-07 — Bowl lines: a whole-number spread gets the half-point hook

- **Owner's report:** the first bowl spreads showed as 7, 6 and 3, and "I thought we were adding half points automatically to whole number
  spreads".
- **Cause:** the rule (2026-09, "convert every non-zero whole-number source spread to the next half point") was only applied to Odds API
  lines. The ESPN line, and the new backup line, were only rounded up to a half point, which leaves a whole number alone, and a test even
  asserted 3 for 3. So a whole-number ESPN spread could tie. It had gone unseen because ESPN's lines had not been in use for bowls.
- **Decision:** a whole-number spread from ESPN or the backup now gets +0.5 (7 reads 7.5); a pick'em stays 0. The provider's own number is
  kept in `source_spread` and the pool's in `locked_spread`, as the 2026-09 decision said. A preliminary line corrects itself on the next
  run (ESPN's every run, the backup's within two hours); nothing is locked yet.
- **Check:** the line-rules test and a sync test for 7 -> 7.5 (source kept 7) and a pick'em staying 0.

## 2026-12-07 — Bowl Pool: early lines from CollegeFootballData when ESPN has none

- **Owner's ask:** the morning after the matchups, ESPN had lines for only the four first-round playoff games, while the sportsbooks had
  every bowl (Tulsa -7.5 over Kennesaw State, for one). "Yes let's get that on there for early lines."
- **Why not the Odds API:** it is off for bowls on purpose. It spends the shared monthly credits on every run, and as built it only locks a
  line on game day.
- **Decision:** for a game ESPN has no spread for, the schedule pull takes CollegeFootballData's line (consensus first). It is read three
  times a day (7 AM, 1 PM, 7 PM Eastern, first quarter hour), only when a game needs it, so it stays far inside the free key's allowance. It
  is saved like ESPN's preliminary line and locks on game day the same way. ESPN's line takes over whenever ESPN has one; the backup never
  writes over ESPN's.
- **Needs:** `CFBD_API_KEY` in Vercel (the score backup's key). Without it nothing changes.
- **Check:** unit tests for the backup's spread (book order, sign, a flipped neutral-site bowl) and its hours; a schedule-sync test that
  the backup fills a missing line, ESPN takes over, and the backup never replaces ESPN's.

## 2026-12-07 — Bowl ticket: a game's two schools sit level

- **Owner's report:** on the clubhouse Bowl ticket, "Fresno St" and "South Alabama" weren't lined up with each other.
- **Cause:** a team box set its content from the top. A two-line school filled its box, while a one-line school beside it sat high.
- **Decision:** on the Bowl ticket, a school's name is centred in the room above its score row, and the score row sits at the bottom. Both
  boxes in a game share one height, so the two names sit level and two final scores sit level too.
- **Check:** a browser test measures every game: names level within 2px (the sample has a two-line school), final scores level within
  1px. It fails on the old layout (5px off). Bowl ticket pictures re-recorded.

## 2026-12-07 — Bowl Pool: a preview pick stops showing once its game has teams

- **Owner's report:** the Bowl Card showed "FAV" under Salute to Veterans and the Frisco Classic for the Commissioner.
- **Cause:** before ESPN named the teams, the Commissioner can try the page by choosing a side ("preview" picks). These are never graded.
  Once the teams came in, the previews still showed as saved picks ("FAV" on the Bowl Card, a lit box on the Bowl Pool page). Nothing
  asked for a real pick, so the game would have gone unpicked.
- **Decision:** the Bowl Pool's read sends back a preview only while its game still has no teams. A game with teams reads open until a team
  is picked and submitted. Players can never make previews, so only the Commissioner is affected.
- **Check:** a unit test for `livePreviewSelections`.
- **Also:** the Add to Home Screen picture now runs on a fixed day before the Bowl Pool opens. On Dec 7 every player's bar gained the
  NCAA Bowls tab, and the test, which read the real date, failed for every change.

## 2026-12-06 — Bowl Pool: before the lines are in, the two boxes are the two teams

- **Owner's report:** the morning the matchups came in, every Bowl Pool game showed the same school on both sides ("Kennesaw St" against
  "Kennesaw St").
- **Cause:** with no line yet, the Bowl Pool page treated the away team as the favourite, then also chose the away team as the underdog.
  The right-hand box showed the away team and saved it too, so the home team could not be picked. The data was right; the clubhouse's
  Bowl ticket was right.
- **Decision:** the page uses the clubhouse ticket's shared rule (`bowlTeamForSide`): the favourite is the line's favourite, else the away
  team, and the underdog is always the other team.
- **Check:** a browser test strips the lines, checks the two boxes name different teams, and checks the right-hand box sends the home
  team. It fails on the old page.
- **Also (owner: "We need to be able to read the horns", then "just highlight the box"):** a picked box drops the megaphone. It keeps the
  school's name in plain lettering and is filled solid: Bowl navy with white lettering by day, gold with dark lettering at night, with the
  gold edge. Bowl pictures re-recorded.
## 2026-12-06 — The playoff Big Board: the spread up top, even logos, a plus for a pick to make

- **Owner's ask:**
  - Keep the playoff layout: a column a game, the game listed up top.
  - "The PICK button looks terrible": rethink it for the small size.
  - Size the logos evenly, as on the classic Survivor board.
  - Put the spread in the header.
- **Decision:**
  - Each game's heading: away, @ home, and the favourite's line in gold under that team (PK under the pair when even; nothing until a
    line is in).
  - A pick is the team's logo filling its square, with each team's own scale evening out the artwork, and no ring round it. A win wears
    a small green tick at its corner; a loss is greyed with a red cross over it, as on the classic Survivor table.
  - A pick you still owe is the dashed gold ring with a plus inside, not a squeezed word. Tapping it still opens your ticket, and its
    spoken label still says "not picked. Open your ticket".
- **Check:** a unit test for the heading's line; the Wild Card board and the Lab's playoff state pictures re-recorded.

## 2026-12-06 — Players page: one place for one player's tools

- **Owner's ask:**
  - The clubhouse beta switch and Extra picks need not be on every card.
  - There should be a consolidated option at the top to pick which player to use them for.
  - The Name / Last seen switch wasn't formatted right.
- **Decision:**
  - A **One player** plate sits under Clubhouse for everyone. It shows the active players' names; pick one and their Clubhouse beta switch
    (players only, not the Commissioner) and Extra picks open under the names.
  - Each card keeps its facts. The beta shows as a **Clubhouse** light among the card's flags while the clubhouse is not open to everyone.
  - Reinstate stays on a forfeited player's card, as it is rare and belongs to that row.
  - Name / Last seen are now two desk switches (the lit one is the order shown), like every other control on the desk.
- **Check:** the behaviour tests pick the player first. The Players pictures and the extra-picks picture are re-recorded.

## 2026-12-06 — The ticket's corner words end on one edge

- **Owner's ask:** FINAL and the record (2–0) should be right-justified with each other.
- **Decision:** the small spaced-out word in the ticket's corner (FINAL, RACE OVER, ALL IN, Saved), and CHANGE on the Big Board's bar,
  take back the letter spacing after their last letter. Their right edge now meets the line under them.
- **Check:** pictures that show the corner are re-recorded.

## 2026-12-06 — Every result on the ticket shows whole

- **Owner's report:** the ticket cut a result to "LOST 17…".
- **Decision:**
  - A result's letters sit a little closer, so "LOST 17–24" fits on one line in a three-place ticket.
  - A score is kept in one piece. When a place is too narrow (four to a row, as in a playoff round), the word goes on one line and the score on
    the next ("LOST" over "14–17", "SUN" over "1:00", "NO" over "PICK"), never broken inside the score.
- **Check:** the room-ticket sweep and every Workshop Lab game state check that no note on the ticket is cut short. Their pictures are
  re-recorded.

## 2026-12-06 — The ticket's corner never runs under the stub

- **Owner's report:** "ALL IN / Change until kickoff" in the ticket's corner ran off the ticket, under its stub. The stub already says ALL IN.
- **Decision:** when all picks are in, the corner says **CHANGE / until kickoff**, the same as the Big Board's bar, or **Locked**.
  - The corner's note may wrap rather than run off.
  - The heading's gap and the corner's type are a touch tighter.
- **The Big Board's bar:** when it is too narrow for both (the Workshop Lab's sample board, a small phone), its CHANGE / until kickoff note
  steps aside, so the title is never overlapped. The ticket below says it too.
- **Check:**
  - The room-ticket sweep gains an all-in picture (`clubhouse-ticket-all-in-phone-390`).
  - Every state checks that the corner stays inside the ticket's body.

## 2026-12-06 — The playoff Big Board: centred lamps, a PICK ring that fits, six games on any phone

- **Owner's ask:**
  - The dots weren't centred.
  - PICK didn't fit its little circle.
  - Is there room for a playoff round's extra games?
- **Decision:**
  - In a playoff round, hidden and empty picks sit in the middle of their game's column, like the logos.
  - The PICK ring is 30px, a little wider than a logo, with its word sized to sit inside it.
- **Room for the Wild Card's six games:**
  - They fit as they are on a 390 phone.
  - On a narrow 360 phone, the game columns and logos give a little, so every name and race word still fits. A test now checks that no name is cut off.
  - The later rounds (4, 2 and 1 games) have room to spare.
- **Check:** two new pictures of the Wild Card board, at 390 and 360.

## 2026-12-06 — Survivor on the ticket is a face-off

- **Owner's ask (2026-12-06):**
  - the pill under the chosen chip should read YOUR PICK, with no extra line below the team;
  - the chips should be bigger, to fill the space;
  - each row should look like the two teams are actually matched up.
- **Decision:** on the green felt, every game is a face-off.
  - The two chips (now 5.25rem, up from 3.4rem) come in to the middle and face each other across a thin gold rule.
  - The "@" sits on that rule as a small gold-rimmed medallion.
  - The chosen chip's pill says YOUR PICK, before and after it is sent; a sent chip also keeps its ★ seal.
  - The line under the team now says only USED, USED WK n or KICKED OFF.
- **Where else it shows:**
  - The Slate's chips keep their SURVIVOR pill.
  - The Commissioner's Survivor practice in the Workshop Lab wears the same felt and face-off, so the practice matches the real ticket.
- **Same day, the Survivor spade lamp:**
  - Its edge was made by shrinking a square, so it ran thick on the lobes, thin at the tip, and filled the stem.
  - It is now the same spade drawn with a stroke, so the edge is one even width all round, stem included.
  - It stays the size of the round lamps beside it.
- **The Big Board's hidden and empty Survivor picks:**
  - The round lamps' glow ring and dark well were also drawn on the spade's square frame. That put a square round every spade.
  - They now apply to the round lamps only. An empty Survivor pick is a dark spade with a faint rim.
- **Check:** pictures with the Survivor lamp or the felt are re-recorded.

## 2026-12-06 — The Bowl sheet settles snappier

- Owner: "too much air" before the Bowl sheet settled; "Can it be snappier?"
- The sheet now settles the moment the scroll ends. Where the browser reports the end (`scrollend`), that is immediate; elsewhere it waits a 70 ms pause, down from 140 ms.
- It eases onto the whole bowl and row in 200 ms (ease-out), replacing the browser's slower smooth scroll.
- A finger or wheel stops the ease at once.
- A test checks that it rests within half a second of the scroll ending.

## 2026-12-05 — The ticket pulls up like a drawer, never leaving the bottom

- Owner, from the phone: the tucked ticket could be dragged up, floating with the floor showing under it. "Squishy up and squishy down is fine but it needs to be convincing."
- On a phone, more of the same ticket now follows it up from below, so it rises like a drawer out of the foot of the screen and no floor ever shows: the paper, plus the dark stub at its own width (narrower when tucked). The pulls themselves are unchanged (`room-ticket.tsx`).
- The computer look, a ticket floating above the bottom, is unchanged.

## 2026-12-05 — The Bowl sheet glides, then settles on a whole bowl

- Owner, from the phone: the Bowl sheet "will only ever do really one game at a time and feels super sticky".
- The cause was the browser's own scroll snapping (mandatory, both ways, a snap point on every cell). It stopped every flick at the very next bowl.
- That snapping is gone. A flick now glides as far as it goes.
- Once the sheet is still and no finger is on it, it eases onto the nearest whole bowl beside the held columns, and the nearest whole row under the header. That keeps the owner's 2026-11-28 "never part way" rule.
- `src/lib/sheet-settle.js` picks the resting place; `src/components/bowl-ticket-sheet.tsx` watches the scroll.

## 2026-12-05 — The Treasurer page, tried out in the Lab first

- Owner: "Do it in the lab." Steve is the pool's treasurer. He would open the page from his name menu ("Treasurer"), the way the Commissioner opens Commissioner.
- The page tracks who has paid with checkmarks only; the app never moves money.
- The try-out is a Lab shelf piece, `LabTreasurer`, with its sample book in `src/lib/lab-treasurer.js`. It uses sample players and saves nothing.
- It sits on the Commissioner's desk (the Control Desk look the owner chose for every Commissioner page, 2026-11-29), not on paper:
  - the answer first: who still owes, and for what;
  - then a gauge for each pool, with its paid-out switch;
  - then the book: one row a player, and a box a pool for each pool they are in (Pick'em, Survivor, and the Bowl Pool only if they joined it).
- On a computer it keeps to 520px, centred (owner: the first desktop look was "way too spread out").
- Going live waits for the owner's word after a look on the phone. That needs a stored table with Commissioner and Treasurer write access, a treasurer role for Steve, and the name-menu entry.

## 2026-12-05 — The yearly logo refresh merges itself

- Owner: "we can automatically refresh the logos each year without commish intervention."
- `.github/workflows/logo-refresh.yml` gets a last job that runs `scripts/logo-refresh-merge.mjs`: after opening the pull request and starting its checks, it waits up to 80 minutes and merges (squash, branch deleted) only when every check has finished and passed. That means `verify`, `database-lifecycle` and all four visual shards.
- If main has moved on, it brings the branch up to date and starts the checks again, at most twice.
- A failed check, or no answer in time, leaves the pull request open with a comment saying why, and the run fails so GitHub emails the owner.
- Bowls (Friday before Selection Sunday) and NFL (July 31) both work this way. Nothing pushes to main directly.

## 2026-12-05 — Loading football re-packed, every pixel unchanged (audit F / EFF-4)

- Owner: "be very thoughtful, we spent a lot of time perfecting the football", then "go ahead" on a lossless-only re-pack.
- `public/football-spin.webp` is a lossy colour picture (VP8, 474 KB) plus a lossless transparency layer (ALPH, 159 KB). A fully lossless re-encode would be 2.9–3.6 MB, so the colour picture is kept byte-for-byte. Only the transparency layer is re-compressed (lossless, no filter: 159 KB → 94 KB).
- File 633,506 → 568,998 bytes (−10.2%). Every decoded RGBA value is identical: checked in libwebp (sharp) and drawn in Chromium, with 0 differing values of 51.8 million. `test/football-picture.test.mjs` pins the decoded pixels' fingerprint, so any future re-encode or redraw has to come back to the owner.

## 2026-12-05 — New bowl logos from the yearly refresh (owner: "we want to use newest bowl logos")

- The yearly logo refresh (#986) found two bowls with new logos: Boca Raton Bowl (now the Cure Auto Insurance shield) and New Orleans Bowl (now the AWM round badge). Owner approved using the newest logos.
- Citrus, Holiday and San Juan could not be checked (no infobox image) and keep their saved logos.

## 2026-12-05 — The clubhouse's front door: sign-in redrawn (option A)

- Owner picked A of three clubhouse sign-in designs: a card of the ticket's paper over the clubhouse room, blurred, with the PIN as four big boxes and a walnut "Come in" button.
- It shows on any device whose clubhouse switch is up (the before-paint script marks `<html data-clubhouse-mode>`, so there is no flash). Today that is the Commissioner and the beta players; from Aug 1 2027 every player who uses the clubhouse. With the switch down the classic sign-in is unchanged.
- One form either way: the PIN is still a single field (the phone's number pad, password managers and the unseen username keep working), laid over the four boxes. The room behind is a 588-byte blurred picture, so sign-in stays light. Under the button, "Forgot it? Ask Tyler." (owner kept the mock-up's line).

## 2026-12-05 — Clubhouse: Get the app from the name menu (option C1)

- Owner picked C ("in your name menu") of three ways to offer the Home Screen app in the clubhouse, then C1 for the mark: a gold dot before the name, not over it.
- In the clubhouse the navy "Add to your Home Screen" bar (and its ✕) no longer shows. On any phone or Chromebook without the app, a gold dot sits before the name and "Get the app" is first in the name menu. It opens a new pop-up (`#app`) with the same steps as before, one numbered card a tap, each with a drawing of what the phone shows and the button to tap ringed in gold (iPhone Safari and other iPhone browsers, links opened inside other apps, Android Chrome/Samsung/Firefox, Chromebook, and the one-tap Install where the phone offers it).
- No "Not now": the dot and the item go once the app is on the device. The classic pages keep the bar, and the Notifications sheet keeps its steps card.

## 2026-12-05 — Clubhouse Notifications: smaller phone buttons

- Owner (from the phone): "These buttons are way too big" about "Send me a test" and "Turn off on this phone" in the clubhouse Notifications sheet.
- In the sheet's phone panel the shared buttons now sit at 40px tall with .86rem text and 16px side padding, and lose the classic page's teal under-shadow. That matches the sheet's own plan choices (40px) instead of a page's 48px call to action. Before: 48px tall, 16px text.
- Clubhouse only (the classic Profile page keeps its buttons). 40px still meets the touch-target floor.

## 2026-12-05 - Bowl ticket: the day's calendar leaf redrawn (option C3, gold band) (owner)

- Owner: "I love the idea of these calendar widgets but the execution is horrid." The date was in Georgia, whose
  old-style figures drop the 4 below the line; the month strip was 8px and cramped. Of four looks (tear-off pad,
  navy and gold, phone calendar) the owner liked navy and gold, "elevated slightly"; of four dressed-up versions they
  chose C3: a navy leaf edged in gold, the month on a brushed-gold band in the Bowl's varsity letters (Graduate, 11px),
  the date in the Bowl serif (Cormorant 700, 24px) with lining figures. 42px wide instead of 34px; clubhouse only.

## 2026-12-05 - iPhone: the strip above the page is solid header-black, not a blurred fade (owner)

- Owner, with a screenshot of the top of the clubhouse on an iPhone: "I really hate this blurry top line." Safari 26
  ignores `theme-color` and colours the strip above the page (around the clock and the camera) from a solid,
  full-width bar fixed to the top of the page; with none, it used the page's light background and faded it into the
  dark header. (#826 only moved the header's top line out of that band.)
- `layout.tsx` now has an empty `.safari-top-tint` bar in the header's colour (`--ink-black`). It paints nothing (its
  background is clipped to text it does not have), takes no taps and is 0px tall except on iPhones and iPads, where it
  is 12px so Safari reads it (WebKit needs more than 10px, the front-most spot and full opacity). The header looks the
  same by day and night, so one colour covers both. Not testable outside a real iPhone: checked on the owner's phone.

## 2026-12-05 - Clubhouse text pass: nothing a player reads is under 11px on a phone (owner)

- Owner: "Let's do a text pass on just the clubhouse view. We want to focus our improvements there going forward."
  Measured in a real browser at phone width (390px) on every clubhouse screen (the room, Big Board, ticket, Survivor,
  Trophy Room, Bowl Pool, rules, notifications, chat, Season Snapshot), in an upcoming and a live week: 40 kinds of
  text were drawn at 7.7-10.9px (the Trophy Room's column names and plaque labels at 7.7px, "Hide chat" at 8px).
- The floor now: labels, column names and tags (W, PICK, IN/OUT, "On this phone") at least 11px (.6875rem);
  sentences (the ticket's note, chat lines, the snapshot's names) 12px (.75rem). Every size was raised in place in
  the clubhouse stylesheets; where a style is shared with a classic page (Trophy Room table, chat), a clubhouse-only
  rule sets it, so the classic pages are unchanged. Re-measured after: nothing under 11px but the site header's
  "Joe Barr Memorial" line (shared header, not part of this pass) and the snapshot chart's axis numbers.
- Workshop Lab try-outs (`lab-` pieces not shown in the clubhouse) are not part of the pass.

## 2026-12-05 - The error recorder (Sentry) loads after the page, not before it (owner)

- Owner: "Let's deal with the Sentry component." Sentry was the biggest single piece of every page's first download
  (about 78 KB gzipped). It now loads once the page has appeared and the browser is idle, like the screen recording
  already did; the recording now follows on the next idle moment after it.
- Nothing is lost: an error before Sentry starts (a thrown error, a failed promise, the error page) is kept in a small
  list on the page (`src/lib/early-errors.ts`, at most 20) and sent the moment Sentry starts; Sentry then listens
  itself. Such an early report has no breadcrumbs or recording. The settings (5% traces, recording only around an
  error, every data category off, the privacy filter) are unchanged and still tested (`test/sentry-setup.test.mjs`).
- Measured (production build with a DSN, gzipped JavaScript up front): Slate 372.3 -> 293.9 KB, Bowl Pool
  363.7 -> 285.3 KB, sign-in 349.4 -> 271.0 KB, Survivor 249.5 -> 171.1 KB. With the chat and sign-in change (#1004)
  the Slate is about 254 KB, a third less than this morning.

## 2026-12-05 - Lighter first load: the chat loads last, the browser carries only Supabase's sign-in part (owner)

- The owner: "Chat can be last to load!" The chat dock's code is now fetched only after the page has finished loading
  and the browser is idle (`pool-chat-later.tsx`). The dock asks for the player's chat setting only on a page that
  shows the chat; which pages those are lives in one place (`src/lib/pool-chat-pages.js`, tested).
- Measured (production build, gzipped JavaScript the page asks for up front): the chat itself was small (about 1 KB).
  The real weight was the whole supabase-js kit, although the browser only ever uses its sign-in part (every read goes
  through the app's /api routes). The browser now loads `@supabase/auth-js` alone (`src/lib/supabase-auth.ts`), built
  exactly as supabase-js builds its `auth` (same address, headers and saved-session key, proven by a test), so nobody
  is signed out. The server's health check keeps the full client.
- Slate (/board) 372.3 -> 332.0 KB, Bowl Pool 363.7 -> 323.5 KB, sign-in 349.4 -> 309.2 KB (about 11% less on each).
- Not changed: the "Get the app" banner still loads up front, because it must be listening when the browser offers
  its one-time install; the error recorder (Sentry, about 100 KB) still starts first so a crash while a page loads
  is still reported.

## 2026-12-05 - The Bowl integrity checks are one file

- `src/lib/bowl-pool-integrity.ts` only re-exported `bowl-pool-integrity.js` with types written out again. The
  JavaScript is type-checked (`tsconfig.policy.json`) and carries the same shapes in JSDoc, so the wrapper is deleted
  and the readiness route and Bowl health import the JavaScript directly. Same code runs; audit finding CLEAN (item H).

## 2026-12-05 - TypeScript 6.0; ESLint 10 and TypeScript 7 wait on Next's lint config

- TypeScript 5.9.3 -> 6.0.3 (pinned exactly, as before). TypeScript 6 no longer loads every `@types` package by
  default, so the policy check (`tsconfig.policy.json`, the JavaScript in `src/lib`) names `"types": ["node"]`.
  Typecheck, lint, the unit suite and the production build pass; nothing that runs in production changes.
- ESLint 10: still not possible. eslint-plugin-react 7.37.5, eslint-plugin-import 2.32.0 and eslint-plugin-jsx-a11y
  6.10.2 (bundled by eslint-config-next 16.5) support ESLint up to 9; the existing Dependabot ignore stays.
- TypeScript 7: not possible yet. typescript-eslint 8.74 (inside eslint-config-next) supports TypeScript below 6.1.
  Dependabot now ignores TypeScript majors with that reason; revisit when typescript-eslint supports 7.

## 2026-12-05 - Runtime updates and the Node 24 pin, before Dec 7 (owner)

- Owner (2026-12-05): "Can you take care of them now?" The updates held for after the Bowl launch ship now:
  Next 16.4.6 -> 16.5.0 (still pinned exactly) with eslint-config-next 16.5.0, Sentry 11.14 -> 11.23, supabase-js
  2.119 -> 2.120, sharp 0.35.5 -> 0.35.6, speed-insights 2.1.0 -> 2.1.1. This supersedes the 2026-10-31 deferral.
- `engines.node` is `24.x`, the version every CI workflow already runs, so Vercel builds and runs on the same Node.
- The lockfile is written with npm 11, which keeps the Linux `libc` fields an older npm drops.
- Majors (ESLint 10, TypeScript 7) are not part of this; they are judged separately.

## 2026-12-05 - Playwright 1.63 -> 1.65 (test tooling only)

- The package and the three `mcr.microsoft.com/playwright` container tags (quality, visual baselines, logo refresh) move
  together to 1.65.2, as the Playwright rule requires. No player-facing code changes; the screenshots must match as
  they are (no re-recording) or this waits until after Dec 7.

## 2026-12-05 - Bowl sync: failed reads proven by running it, and the file split by concern (before Dec 7, owner)

- Owner: "Can we not handle everything right now?" Both changes leave the Bowl sync doing exactly what it did, so they are
  done before the Bowl Pool opens. The runtime library updates and the Node `engines` pin stay after Dec 7 (they change
  what production runs; the 2026-10-31 entry already deferred the pin).
- The last code-text check from the 2026-12-04 test work ("every Bowl sync read checks its error") is now run:
  `bowl-sync-read-failures.test.mjs` fails each of the game-day run's database reads in turn, and
  `bowl-schedule-sync.test.mjs` each of the import's; the run must stop naming the read. Turning off any one of the
  ten checks fails a test.
- `sync-bowl-pool.ts` (32.9 KB) keeps the run (`syncBowlPool`, the season status); the sources (ESPN, the Odds API,
  team rows) moved to `bowl-sync-sources.ts`, the annual import to `bowl-sync-schedule.ts`, lines and scores to
  `bowl-sync-lines-and-scores.ts`. Every code line is unchanged (sorted-line comparison); the old file still exports
  `syncAnnualSchedule`, `syncScheduleAndLines` and `BACKUP_WAIT_MINUTES`. The NFL worker test now also refuses the new files.

## 2026-12-05 - Big docs: view states split by area, decision log archived

- `docs/VIEW_STATES.md` (62 KB) keeps its rules (widths, themes, refreshing baselines) and an index; each area's
  states moved word for word into `docs/view-states/` (player pages, Commissioner and Trophy Room, clubhouse,
  Workshop Lab, phone app and email). A new state's row goes in its area's file.
- The decision log passed 60 KB after five days, so "archive what is older than two weeks" no longer kept it short.
  The rule is now "keep the newest day or two"; 2026-12-02 to 2026-12-04 moved unchanged to
  `docs/decisions/2026-12-early.md`.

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

