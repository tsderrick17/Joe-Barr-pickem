# Commissioner controls

Read before changing a Commissioner page (the Wheel and its spokes: Game day, Health, Messages, Players, Bowl Pool, Season, the numbers pages, Workshop).

## Where things are

The Commissioner area opens on the Wheel (`/admin`); each spoke is a page (`SPOKES` in `src/lib/commissioner-wheel.js`). Older docs
and decision-log entries name panels from before the Wheel: Automation Health is now **Health**, Connected Systems and the
grading charts are **Odds credits**, Season Readiness is **Season**, and the Email center or Reminders view is **Messages**.

| Spoke | Address | What is on it |
| --- | --- | --- |
| Game day | `/admin/gameday` | the operations map (Week handoff / Round handoff / Season finish gates), the week so far (grading dashboard), Checks and manual runs (line-lock check, score check, Launch preflight), Game exceptions, score corrections, final-score reconciliation, schedule reviews |
| Health | `/admin/health` | What needs you, What runs by itself (workers), Check final scores, Emergency switches, the activity log, the weekly note preview, the Sentry check, sign-in protection |
| Messages | `/admin/reminders` | messages at a glance, scheduled, delivery problems, not needed, the Email image studio, the selections email, a delivery test |
| Players | `/admin/players` | every player (emails, the app, notifications, visits), Add a player, Extra picks, Clubhouse for everyone |
| Bowl Pool | `/admin/bowl-pool` | the Bowl schedule, lines and fixes (Reschedule, a missing line) |
| Season | `/admin/season` | Season readiness checks (with the Opening Week checklist), the odds feed, Import games (full season or a slate) |
| Pool stats | `/admin/stats` | Pick'em records and splits, every season on record |
| Odds credits | `/admin/odds` | credits this month, month-end forecast, credits per game (15- and 30-day averages), how fast finals arrive, the score-checking schedule in force |
| Free limits | `/admin/limits` | every account the site runs on, against its free limit |
| Workshop | `/admin/workshop` | the showroom of every custom piece, and the Lab |

## Dashboards and pages

The grading dashboard (Game day; its log is on Health) uses every data point recorded, not a window of recent rows. The
polling histogram (new game finals by retry rung) reads every score run that
recorded a rung on the current polling schedule (`SCORE_LADDER_VERSION`; a rung number means a
different time after kickoff under a different schedule), in pages, and says which date it
starts from. It draws the 5- and 10-minute windows as shares of every final and gives the later
windows (20 minutes and up, and the last check) as one count below the chart. Earlier checks did
not record the schedule and are not guessed. "Last score sync" reads score runs only, Worker activity
shows the latest run of each worker, and the efficiency totals are season to date.

The Grading charts share the dashboard's selected period and adaptive refresh:
every minute while games are live, attention items are open, or a scheduled
kickoff is within 15 minutes; otherwise every five minutes. Polling pauses while
the tab is hidden and refreshes immediately on return. A periodic poll is skipped
while another dashboard request is in flight. The Standings page polls every
three minutes while visible, refreshes when the player returns (at most every 30
seconds), and refreshes exactly at each pick reveal. Reminder delivery is gated
in Supabase so idle ticks never call Vercel.
If a Commissioner response omits a measurement, its
numeric label displays a dash instead of crashing the surrounding dashboard.
The Home standings read does not perform Survivor enrollment or elimination
maintenance; those changes run through the existing scoring and selection paths.
Season-wide pick reads paginate through PostgREST's 1,000-row response limit.
Commissioner-facing player activity is best-effort and rate-limited to one write
per player per 15 minutes per warm function, with a database-side cutoff to
coalesce concurrent instances. Chat, settings, snapshot, and Home reads do not
update activity; successful sign-in and player actions do. Board and Survivor
reads can also refresh activity, subject to the same throttle.
The Players page (Commissioner only) shows for each player: emails on or off, whether they have ever opened the installed app, whether a phone
or computer is subscribed to notifications, the days they visited in the last seven (`player_visit_days`: one row per player per Eastern day,
written once a day per warm function), when and on what they were last seen (a short fixed label such as "iPhone · Home Screen app" or
"Windows computer · Chrome", made on the server from the browser's User-Agent; the raw text is never stored), and totals across the pool.
The installed app marks its requests with an `X-Pickem-App` header, which is how "has the app" is known; it reads "not yet" until the player
opens the app once. The device and visit figures ride on the same throttled activity write, and a device change is written even inside the
15-minute window. If the visit or notification records cannot be read the list still loads and that figure says "Unknown" or is left out,
never a false zero.
Monthly credit usage runs from the first UTC day through today, with daily and
cumulative views of recorded provider costs (charged failures included).
Provider-reported quota snapshots remain separate from logged costs. Receipt
queries paginate so a busy month cannot silently lose older records.
Slate efficiency uses exact kickoff times; legacy receipt attribution is
explicitly estimated and withheld for overlapping windows. The ladder plots
fresh-final counts with widths proportional to configured polling gaps.
The provider cost chart's 15- and 30-day averages count only slates that started on or after midnight Eastern on Monday, November 2, 2026
(`SCORE_POLLING_AVERAGES_SINCE` in `src/lib/provider-chart-data.js`, sent to the page as `efficiency.averagesSince`), the day score checks moved to the
5-minute rhythm, so the averages measure the polling in force now.
The Pool stats page's Pick'em performance splits are Favorites, Underdogs, Home, Away and International (owner, 2026-11-30). A game whose locked
spread is 0 is a pick'em game: the line names the home team as its "favorite" only by the pool's PK convention, so such a game is left out of
Favorites and Underdogs (their shares make the whole between them). An international game (`games.is_international`) is its own line and never
counts as Home or Away; it still has a favorite and an underdog (`recordsFor` in `src/lib/group-stats.js`). The streaks are the Trophy Room's; Pool stats no longer shows them.
The splits table and the five-team table each have an All-time / This season switch (top right); This season is the newest season's graded picks alone (`thisSeason`).

The Commissioner area is the operational control plane. Its intended order is:

1. Read the quiet watchdog and Health.
2. Run Season readiness checks or the Opening Week checklist (Season), or Launch
   preflight (Game day), as appropriate.
3. Let scheduled automation run normally.
4. Use the matching manual line, score, schedule, reminder, or watchdog control
   once when recovery is required.
5. Use final-score reconciliation or Game Exceptions for verified anomalies.
6. Confirm Season readiness and every settled game and pick before a rare
   lifecycle recovery.

The Email image studio renders the same PNG artwork and HTML used by delivery,
with phone/desktop previews and image downloads. Standings and recap selections
share one row per player. Images fit their content; Survivor shows at most six
completed weeks, with earlier history on the website. Commissioners edit
template wording, not image density; sent artwork uses an immutable rendered
asset so later wording or renderer changes do not restyle an earlier email.
Preview generation does not send mail, queue messages, or persist a recap
snapshot. Saved data and fictional layout samples are explicitly distinguished
when final data is unavailable. Grading remains the place to correct results.

The Messages page is an action queue, not a health score: it plainly lists
automatic messages, items needing attention, and empty reveal windows intentionally
suppressed. The Commissioner may edit
standard future wording but cannot create an ad-hoc scheduled pool blast. The
built-in email test sends only to the signed-in Commissioner's opted-in address,
never the player pool.

Manual controls are recovery paths, not alternate implementations.

## The Commissioner area and its pages

- The Commissioner area (`/admin`, Commissioner only): the Wheel, ten spokes each with its own address (`SPOKES` in `src/lib/commissioner-wheel.js`):
  `/admin/gameday`, `/admin/health`, `/admin/reminders` (Messages), `/admin/players`, `/admin/bowl-pool`, `/admin/season`, `/admin/stats`,
  `/admin/odds`, `/admin/limits` and `/admin/workshop` (the Workshop showroom) and `/admin/workshop/lab` (the Workshop's Lab, the same spoke: Showroom and Lab tabs at the top of both; Commissioner-only try-outs on a shelf of chips (`?try=`, remembered on the device): the Clubhouse, the Survivor table (with a Lamp-lit night switch), the Horse race and the haptics Feel test, which moved there from Notifications; sample data in `src/lib/lab-samples.js`; nothing in the Lab changes pool data. The one working tool on the shelf, last and never opened by itself, is the Commissioner's Survivor practice (`?try=practice`, owner 2026-12-03): this week's real games on the Survivor half of the real ticket, as though the Commissioner were still alive. Survivor's rules apply (one team straight up, each team once a season, locked at its kickoff, regular weeks only), enforced by `save_survivor_practice_pick` into `survivor_practice_picks`, a table nothing else reads: never Survivor, the standings, emails, pushes or another player. `GET`/`PUT /api/admin/survivor-practice` is Commissioner-only; graded on screen from the real finals by `gradeSurvivorPick`, and the practice player never goes out). One read of `/api/admin/operations-map` for the whole area colours the rings and fills
  the hub's Needs you list (`spokeStatus`, `needsYou`): a stage needing attention marks Game day (Season for the schedule stage), open watchdog
  incidents mark Health red, and Odds credits shows credits used (amber from 88% of the limit). Every page shares the bar and the bottom dial (`src/app/admin/layout.tsx`; the dial is sticky at the foot of the page, not fixed to the screen, because an iPhone home-screen app let a fixed bar drift up mid-screen while scrolling); the dial's rules (where a drag lands, the cancel, the flick, the settle) are
  `releaseTarget`, `dialPlace` and `swingAt`. There are no fold-down drawers on the pages: every tool of the old Today, Performance, Season and
  Bowl Pool tabs is on its page in plain view. The Handbook is retired (2026-11-29): the pool constitution
  (`src/lib/pool-constitution.ts`), written to the player in parts and articles of short lettered clauses, each stating something the site
  enforces, is the clubhouse's rule book. When a pool rule changes, its clause changes in the same pull request.

- The numbers pages (Pool stats, Odds credits, Free limits) share one chart engine (`src/components/commissioner/dash-chart.tsx`, its arithmetic in
  `src/lib/dash-chart.js`): one y-axis, a hairline grid, 2px lines, columns at most 24px wide with a rounded top, a legend for two or more series,
  labels only at line ends and column tops, a crosshair and read-out under the pointer or finger, and a hidden table with the same numbers. Two series
  colours, green and cognac (`--dash-s1`, `--dash-s2`; checked for colour-blind readers, so the second is always dashed or labelled too); red only for
  limit lines. The finals histogram's bars are as wide as their polling windows (the owner's ask). The figures are the same ones the old Performance
  tab read: `/api/admin/grading-dashboard`, `/api/admin/pool-stats` and `/api/admin/account-capacity`.
- Workshop (Commissioner): the showroom at `/admin/workshop`, a spoke of the Wheel with the shared bar and dial. Every custom piece (the real components with sample data) appears once, packed into one board with no gaps: a slightly darker well holding a soft card for each piece, each tile shaped for its piece. Its place comes from three maps in `WORKSHOP_LAYOUTS` (`src/lib/workshop-board.js`): a phone (2 columns, under 600px), a tablet (4) and a computer (6, from 1024px); a unit test checks each map holds every piece once, each in one rectangle, with every cell covered. A tap plays a piece. Its settings open only from its tune button, in the Commissioner sheet. Settings are kept on that device (`localStorage` `pickem-workshop`; a save that no longer fits is ignored piece by piece) and change nothing for players; Your settings gives the text to send so a value can be made the default in code. The pull-to-refresh strip slides by hand or plays a whole pull on a tap; the strip is drawn as wide as its tile has room for, so none of it is cut off. One trophy banner hangs at a time: its pool is chosen in its settings, and each pool keeps its own words and colour. The split-flap counter shows either Bowl Card style in one tile, chosen in its settings and shown at the same size (a tap flips it again; each style keeps its own number and pace). The Bowl pieces read the Bowl's own colours in the Workshop as on the Bowl pages. The easing of the pick highlight, megaphone and crest rules is a setting too (`--selection-sweep-ease`, `--megaphone-raise-ease`, `--crest-rule-ease`), and "Zoom in tile" and Play by itself are for looking only and never appear in the settings to copy. The board plays itself: one clock (`WORKSHOP_BEAT_MS`, 1.4 seconds) and on each beat the next piece in reading order that is on screen plays its moment (`WORKSHOP_RIPPLE`; the football, which always turns, and the out-of-the-race banner sit out). No piece has a timer of its own. The clock rests while the tab is hidden, while a sheet is open, when the device asks for reduced motion, or when Play by itself is off (on by default, remembered on the device). A tap still plays a piece at once. Three pieces carry a small line saying where they live: the Submit button "2 of 2 picked" ("Saved" once saved), the pick highlight "-3.5 · the pick", and the result stamp the final it was graded on ("Won 27-20", or "Lost 20-23" when it shows L). Left off on purpose: the turntable (120 pictures), the app-icon badge and the Home Screen banner (they depend on the phone). Nothing in the Workshop reads or writes pool data.
  A phone notification **mirrors its email**: when the reminder worker sends a player's email (`deliverEmailReminder`), that player's phones get a notification with the
  email's subject as the title, its message (plus the champion or elimination line, when it has one) as the body, and the same destination page (one shared
  `reminderDestinationPath`). Same audience, same moment, same choices: the recipients are exactly the players the email's choices selected, and only emails
  sent in that run notify (a repeat run, or an email that failed, sends none; a retried email that finally goes out notifies then), so a phone never gets a
  message twice or one its email choices did not allow. A phone problem is logged and never changes the email result.
  The number on the app icon is the player's **picks still to make this week** (`picksStillToMake`, `src/lib/picks-to-make-rule.js`): the Pick'em picks the week allows minus those made (never more than the open,
  unpicked games), plus one while they are still in Survivor and have not picked; zero when nothing is open. It is set three ways: by each mirrored notification (so it is right with the app
  closed), when the Home Screen app opens or is returned to (`/api/badge`, at most once every five minutes), and right after picks are saved. Bowl Pool picks are not counted yet.
