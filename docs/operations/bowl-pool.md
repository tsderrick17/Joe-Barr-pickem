# Bowl Pool operations

Read for the Bowl Pool's yearly set-up (logos, schedule), its health checks and its emails.

## Bowl Pool assurance

The Bowl Pool has its own integrity and settlement reconciliation checks. The
commissioner readiness panel reports missing teams or locked lines, ordering or
status corruption, missing result receipts, pending final picks, and pick/result
mismatches. The watchdog raises one commissioner incident per kind of problem
(`bowl-pool-teams-needs-review`, `-line-`, `-final-`, `-settlement-`, `-structure-`), so a new
kind still alerts while an older one is open; the text names the bowl and date.
Games out of kickoff order are only a warning on the readiness panel (the schedule
pull and Reschedule keep the list in date order, so it means a hand-arranged order).
A game still scheduled or live six hours after kickoff has no final score: the Bowl
Pool raises `-final-` and the NFL raises `final-overdue-nfl` (NFL score checks stop
72 hours after kickoff, so the alert is the cue). If ESPN cannot be read the Bowl
worker still starts games, settles and grades, then ends the run as failed with the
reason; the readiness panel's cron health reads that `bowl_scores` run.
Only ESPN's `STATUS_FINAL` is a result (a cancelled game's 0-0 is never graded). A game
ESPN lists as `STATUS_CANCELED` is cancelled automatically on the second Bowl worker run
in a row that sees it so (`espn_cancelled_seen_at` holds the first sighting and is cleared
when ESPN stops saying it); it is the Commissioner's Cancelled button (picks voided, history,
audit) plus an open schedule-change note ("... was cancelled automatically because ESPN lists
it as cancelled"), which shows in the exceptions panel and the readiness "Schedule changes"
count until marked reviewed. A new kickoff ESPN gives before the old one arrives is applied automatically (picks and
locked line kept, a schedule-change card to review). `STATUS_POSTPONED` with no new time is never automatic: the overdue-final alert
names the game and the Commissioner records the postponement. Players see "Final score
pending" on the game once it is overdue.
A team-less game is a problem at once for an ordinary bowl, but a College Football
Playoff game after the first round only within 36 hours of kickoff (it waits for
the earlier rounds), so launch day with the later playoff rounds still open is
healthy. The public monitor contract is `GET /api/health/bowl-pool`; it returns
only `ok` or `unavailable` and is safe to monitor externally.

A bowl final ESPN changes after the pool graded it is handled as the NFL's is. On every
Bowl worker run the finals of the last three days are compared with ESPN's; a different
score opens a review (`bowl_score_correction_reviews`). Once ESPN has given the same new
score on two looks 10+ minutes apart, and CollegeFootballData (when set up) does not
disagree, the Commissioner gets one "Bowl Pool score correction" note with old vs new and
whose picks it changes. Nothing changes until the Commissioner chooses on the Bowl Pool page:
Apply (`apply_bowl_score_correction_review`: new score, every graded pick on the bowl graded
again by the game-day rule with its pick history, the audit row
`bowl_final_score_corrected`, a chat note) or Keep as is (never asked again for that score).
A season whose champion is already crowned refuses Apply; that rare case is settled by hand.
A failed look is a `bowl_scores` warning and never stops the worker run.

The encrypted backup workflow restores and verifies the Bowl Pool tables in its
disposable PostgreSQL database. A restore that lacks Bowl Pool tables fails the
backup job even when the general database export is readable.

### Logos, every year

The site shows three kinds of team art. Each has one yearly check, listed again in the SOP index calendar.

**Automatic:** `.github/workflows/logo-refresh.yml` (`scripts/refresh-logos.mjs`) fetches the current bowl logos (from each bowl's
Wikipedia article, on the Friday two days before Selection Sunday) and NFL logos (from ESPN, on July 31). When any changed it
pushes them to a `logo-refresh-...` branch, records the Linux visual baselines on it, opens a pull request (GitHub emails the
owner). The pushes, the pull request and the merge use the owner's token, the repository secret `LOGO_REFRESH_TOKEN` (owner,
2026-12-16), so GitHub starts the pull request's checks as for any pull request; checks started by `workflow_dispatch` never count
toward main's required checks, and nothing the workflow's own token does starts a workflow. Once every check has passed it merges the
pull request itself (owner, 2026-12-05: no Commissioner step; `scripts/logo-refresh-merge.mjs`); a failed check leaves it open with
a note saying why, and the run fails so GitHub emails the owner. Without the secret, or with an expired one, it still opens the pull
request (this needs the repository setting "Allow GitHub Actions to create and approve pull requests", on since 2026-12-02), starts
the checks by name and leaves it for the Commissioner's "Merge" with that reason. The token: a fine-grained personal access token for
this repository only, with Contents and Pull requests read and write; renew it before it expires. If the pull request cannot be opened, an issue says where the branch is. A new bowl still needs its row in
`src/lib/bowl-logos.js` and its article in `BOWL_ARTICLES` (by hand, below); the job can be run any time from the Actions tab.

- **NFL team logos (every August, after the schedule import).** The 32 logos are `public/team-logos/<ABBR>.png`
  (500 x 500, transparent), used on the Survivor board and chips. If a team changes its logo, name or
  abbreviation, or a new abbreviation shows up in the imported schedule, save the new 500 x 500 logo under
  that abbreviation and run `node scripts/measure-team-logos.mjs` so it reads at the same size as the rest
  (`test/team-logo-scale.test.mjs` checks the result). A team without a file shows a broken image, so look
  at the Survivor board once the new season's schedule is in.
- **College teams (nothing to do).** The Bowl Pool shows college teams by name and colour only, no logos.
  Their colours come from ESPN with every December schedule pull, so a school that changes colours updates
  itself.
- **Bowl logos (every December):** below.

### Bowl logos (every December)

The clubhouse's Bowl ticket flies each bowl's real logo on a pennant in that logo's colours. The logos are
small webp files in `public/bowl-logos/` and the table that matches a bowl's name to its logo and colours
is `src/lib/bowl-logos.js` (matched by name, so a sponsor change in front, such as "TaxSlayer Gator Bowl",
needs nothing). Once the December schedule is imported, check the Bowl ticket's pennants: a bowl that
flies a plain navy pennant with only its name has no logo yet. For each one, and for any bowl whose logo
changed:

1. Take the logo from the bowl's Wikipedia article (the infobox image, full size: the drawing itself when it
   is an .svg; space requests out, Wikipedia refuses quick repeats) and save it untouched as
   `assets/bowl-logos/<name>.svg` (or .png/.webp). Then run `node scripts/fit-bowl-logos.mjs <name>`: it
   makes `public/bowl-logos/<name>.webp` from that original on the standard clear 288 x 138 canvas (three
   times the pennant's size, sharp on a phone) at the same size as every other bowl's (a test checks every
   file). A logo on a solid white box, or with a tag or sponsor line to cut off, gets a line in the
   script's PREP list. The logos are about the football: a sponsor's name or mark that stands apart from
   the logo (a separate line or piece that comes off without changing the logo itself) is cut off; a
   sponsor printed inside the badge, or one that is the bowl's name, stays.
   A small trademark mark (®, ™, ©) standing apart from the logo is cleared automatically on every run
   (`scripts/logo-marks.mjs`; the run logs each one, e.g. "citrus: dropped a small mark"); a mark printed on the
   logo's own artwork stays. Look at the logged ones in the yearly refresh; `keepMarks: true` in PREP keeps a
   logo's marks if one was wrongly taken.
2. Add or update its row in `src/lib/bowl-logos.js`: a pattern for its name, the logo file, a short name
   for the plain pennant, and a cloth and hoist colour taken from the logo.
3. `node --test test/bowl-ticket-view.test.mjs` checks every listed logo file exists.

A bowl that is gone can keep its row; it simply never matches.

### Bowl Pool email operations

Active Bowl Pool participants who have pool email enabled receive the same
automatic delivery protection as NFL pool messages; there is no separate Bowl
email opt-in. An individual unpicked-game reminder is eligible three hours
before that game's Eastern kickoff and is evaluated against the recipient's
current saved picks at send time. The daily results recap runs at 5:00 AM
Eastern on the day after a Bowl gameday, waits until that day's games have
terminal results, and can include the full day's schedule in a compact,
responsive image. Each reminder and recap is keyed and recorded with an
immutable source snapshot, so retries cannot duplicate a delivery or mutate a
previously sent result.

The Bowl Pool's opening announcement (one email and one phone notification to everyone with pool emails on, 9:00 AM Eastern on December 7) is queued by the
same sweep once that time comes. On December 7 check that the reminder `bowl:<season>:open` exists in the Commissioner's reminders, that it went out (it is
sent once; it cannot be queued twice), and that its first game is the one on the schedule. If the first game starts before it goes out, it is dropped on purpose.

A last call (one email and one phone notification, "Last call for the Bowl Pool") goes 24 hours before the first Bowl kickoff to the players who have not joined the
Bowl Pool. It is queued by the same sweep when it comes due (reminder `bowl:<season>:last-call`, from the earliest scheduled game, and only if that game's time is
confirmed), and who has not joined is decided when it is sent: active, pool emails on, and no Bowl entry of any kind this season (a player who joined and then
opted out is not asked again). If the first game's time moves, its queued last call is cancelled and the sweep queues a fresh one for the new time.

To see either message before players do, open Messages, open the Email image studio and choose "Bowl Pool opening announcement" or "Bowl Pool last call": it shows
the email subject, the phone message and the email itself, worded from the real first game as the schedule stands. "Send this to my email and phone" sends it to the
Commissioner alone (never the pool; it needs the Commissioner's own pool emails on). Their wording is fixed in the app, so there is nothing to save there.

The ESPN schedule pull raises the warnings `Bowl Pool games ESPN no longer lists` (a row ESPN has dropped: look at it before players do) and `A Bowl Pool game could
not be updated` (the database refused a matchup or kickoff that picks or a locked line hold; the Commissioner's schedule-change review lists
what ESPN changed). Warnings like these are not left only in the Vercel log: they appear under Commissioner -> Automation -> Recent warnings with how many times and when
they were last seen (kept 30 days), and each is sent to Sentry once when it first appears and again only if it returns after 12 quiet hours. The FCS playoff and the
Celebration Bowl never enter the pool.

Before the player-visible December launch gate, Bowl placeholders and missing
lines are intentional and do not make the public Bowl health monitor fail. From
player visibility onward, even before first kickoff, the endpoint checks
schedule, locks, results, receipts, and settlement reconciliation. A cancelled,
postponed, or no-contest game is recorded through the Commissioner Bowl
exceptions control so its picks are voided or retained according to the
documented rules rather than graded as a loss. A postponed game is put back on
the calendar with the same control (Reschedule, with the new kickoff): its picks
stay, players can change them until the new kickoff, and its reminders are
rebuilt for the new time. The Commissioner does this on the Bowl Pool page: a postponed
game lists a date and a time (Eastern) with a Reschedule button. A game ESPN and the odds
feed gave no line shows under "Bowl Pool lines" from the evening before its line locks (or
once it is final); pick the favorite, type the spread with a half point (3.5, never 3), and
Set line. That line is official at once and is never replaced by a feed. Every locked line, whichever step locked it, is written to
`bowl_pool_spread_history` by the database itself (trigger `record_bowl_line_lock`), and a locked line can no longer be changed, for the
NFL's `game_lines` too (`protect_locked_line`). The Bowl pick history only grows, like `audit_logs`, and the Commissioner has no Bowl date
exceptions (competition parity audit, 2026-12-17; `test/integration/competition-parity-bowl.test.mjs`). The reminders' schedule for the whole season
(December 1 to January 27) is rehearsed by `test/bowl-season-calendar.test.mjs`,
and the database side (games kicking off one at a time, postponement,
cancellation, reschedule, reminder keys) by
`test/integration/bowl-pool-season-rehearsal.test.mjs` in the isolated workflow.
