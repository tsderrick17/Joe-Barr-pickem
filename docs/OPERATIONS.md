# Lead Pipe Locks operations

## Routine production smoke

The **Weekly production smoke summary** is scheduled Mondays at 14:30 UTC
(7:30 AM Pacific daylight time, 6:30 AM Pacific standard time) and can also
be dispatched manually from GitHub Actions. It checks the
canonical site plus the public availability, automation, worker, backup, and
Bowl Pool health contracts. A failure means the corresponding contract needs
investigation; it does not authorize manual scoring, reminder, or schedule
work. The post-deployment smoke gate remains the faster release check.

When two pull requests are merged within a minute of each other, Vercel can
build the first and never start a build for the second (it happened with the
trophy pictures and pull-to-refresh: the site served the first for hours). After
a quick pair of merges, confirm the newest commit has a `Vercel` status and a
Production deployment (`gh api repos/<owner>/<repo>/deployments`); if it does
not, merge one small commit to `main` to trigger the build.

## Backup and retention

The daily GitHub Action **Encrypted database backup** creates an encrypted
export every morning at 09:17 UTC (5:17 AM Eastern during daylight time, 4:17 AM
during standard time), after the night's late games are graded, so a bad day
loses at most a day of picks. Monday's export is retained for 90 days (GitHub's
maximum for a public repository) and the other days' for 30, so the newest month
is daily and the three months before it weekly (Supabase Free keeps no backups
of its own). Until 2026-11-04 it ran weekly. One export is a single
encrypted file (`production-backup.tar.enc`) holding four parts: `roles.sql`
(custom roles), `schema.sql` (tables, functions, triggers, policies),
`auth-schema.sql` (the structure of Supabase's `auth` schema) and `data.sql`
(every row of the public tables, plus players' sign-in accounts from `auth`
without the short-lived sessions and tokens, so a restore keeps every player's
PIN working). Until 2026-10-31 it
held the schema only, so there was nothing to restore.

The workflow proves each export before keeping it: it decrypts it, restores it
into a disposable database, then `scripts/backup-verify.mjs` counts the rows of
every table in the export and in the restored copy and fails if any table came
back with a different count or if a table that must have rows (players,
seasons, games, scoring periods, teams, picks, sign-in accounts) has none.
Not backed up: Vault secrets (the cron secret; re-create them from where they
are stored), Supabase Storage files, and the sessions players re-create by
signing in.

Before enabling it, add one GitHub repository secret:

- `BACKUP_ENCRYPTION_KEY` — a unique, long passphrase stored somewhere safe
  outside GitHub.

The existing `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, and
`SUPABASE_PROJECT_ID` secrets are reused. To test, open GitHub **Actions** →
**Encrypted database backup** → **Run workflow**. Do not download or decrypt a
backup unless recovery is genuinely required.

### Restore runbook

Only for genuine recovery; never restore over production first.

1. Download the newest successful `pickem-production-backup-*` artifact from
   GitHub Actions → **Encrypted database backup**, and unzip it.
2. Decrypt and unpack (the passphrase is `BACKUP_ENCRYPTION_KEY`, kept outside
   GitHub):
   `openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -in production-backup.tar.enc -pass env:BACKUP_ENCRYPTION_KEY | tar -xf -`
3. Create a new empty Supabase project (or use the isolated test project).
   Restore in this order with `psql` as the database owner: `roles.sql`
   (role errors for roles that already exist are fine), `auth-schema.sql`
   (on a project that already has an older `auth` schema, drop it first),
   `schema.sql`, then `data.sql` run with
   `--command "set session_replication_role = replica;"` before `--file` so
   triggers and foreign keys do not fire while rows load.
4. Check it: the row counts of players, picks, games and seasons against the
   workflow log of the run that made the backup (it prints every table's count).
5. Re-create what the backup does not hold: the Vault secrets and cron secret
   (the migrations create the schedules), the Vercel environment variables if
   the project changed, then run Launch Preflight.
6. Players keep their PINs (sign-in accounts are restored; the PIN pepper in
   Vercel must be unchanged). Point production at the new project only after
   an isolated rehearsal passes.

Retention policy: scoring, official picks, locks, seasons, championships, final
save receipts, and email receipts are never automatically deleted. A weekly
database-local guardrail removes only `sync_runs` and resolved
watchdog/schedule-review operational records after 180 days, and pg_cron's own
run log (`cron.job_run_details`, about 2,200 rows a day, which had grown to
113 MB) after 7 days. Postgres reuses the freed space at once; the reported
database size drops only after a one-off `vacuum full cron.job_run_details;` in
the Supabase SQL editor. At the certified
August 1 turnover, earlier pre-kickoff pick-save snapshots that a later save
replaced and redundant preliminary spread snapshots are removed; the final
snapshot and every official competition record remain. It never calls a
provider or needs an app secret. The Commissioner Connected systems section
includes a read-only per-table size breakdown for review.

## Secrets and keys inventory

Where each secret lives, what stops without it, and which check notices. Values are
never written here, in a pull request, in a log or in a chat. "Expires" says whether
the secret lapses by itself; where it does, the date is set in that service's
dashboard when the secret is made, so look there (the app cannot read it).

| Secret | Lives in | Expires | What breaks | What notices |
| --- | --- | --- | --- | --- |
| `CRON_SECRET` | Vercel (all environments) **and** the Supabase Vault `cron_secret`; the two must match | No; change both together | Every automation route answers 401, so scores, lines, reminders and the watchdog stop | Launch preflight "Cron authorization" (compares Vercel with Vault); the automation heartbeat monitor goes red |
| `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`) | Vercel | No, unless rotated in Supabase | Every server route and worker | `/api/health`, UptimeRobot, Sentry |
| `PLAYER_AUTH_PEPPER` (32+ characters) | Vercel (all environments) | No; never rotate casually (see the Commissioner runbook, "Verify protected player credentials") | PIN sign-in is unavailable | Launch preflight "Player sign-in credential" |
| `ODDS_API_KEY` | Vercel | Set by the provider's plan; credits renew monthly | NFL lines and the score fallback; Bowl lines | Launch preflight "NFL odds provider" (zero-credit check, tried three times a few seconds apart before it fails; the watchdog re-runs a failed daily check after 15 minutes); the `score-polling-paused` watchdog alert when automatic score checks are paused for the month's credits |
| `CFBD_API_KEY` | Vercel (Production) | No (free CollegeFootballData.com key; the free tier allows 1,000 calls a month, a bowl season uses about 300 at most) | Nothing stops: without it the Bowl Pool's second score source is off and ESPN's finals are saved alone, as before | Commissioner → Bowl Pool readiness: "Score backup not set up" (warning), "refused its key" (problem), or in the details "The score backup answers (N of last season's postseason games final)" |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | Vercel | Set when the key is made in Brevo | All pool email; the Commissioner's watchdog email (the phone alert still goes) | Launch preflight "Brevo delivery account"; a "watchdog alert email could not be sent" warning on the Automation tab. Whether the sender's domain is **Authenticated** in Brevo is only visible in Brevo itself |
| `GITHUB_USAGE_TOKEN` | Vercel | Set when the token is made in GitHub | Nothing player-facing: the backup health check and usage panel fall back to anonymous reads | The usage panel shows "unavailable" |
| `SENTRY_USAGE_TOKEN`, `UPTIMEROBOT_READ_ONLY_API_KEY` | Vercel | Set when made | Only the Commissioner's account-capacity panel | The panel shows that service as unavailable |
| `BACKUP_ENCRYPTION_KEY` | GitHub repository secret **and** a safe place outside GitHub | No | Backups still run but cannot be decrypted if the passphrase is lost | Nothing, until a restore is attempted: keep a second copy outside GitHub |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID` | GitHub repository secrets | Set when the token is made in Supabase | Production migrations and the daily backup | The backup health monitor turns red within two days; the Supabase migrations workflow fails |
| `PICKEM_TEST_*` (isolated database URL and keys) | GitHub `isolated-test` environment | The isolated project pauses after a week without traffic (the weekly keep-alive prevents that) | The `database-lifecycle` check and the weekly rehearsal | The `database-lifecycle` check fails; Supabase emails about a paused project |

Not secrets, so they are not rotated: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
`NEXT_PUBLIC_SENTRY_DSN` (public by design; never put a token in a `NEXT_PUBLIC_*` variable), the optional
`NFL_FULL_SCHEDULE_URL` override (default: nflverse) and `BOWL_POOL_ODDS_API_ENABLED` (a switch).

## Provider allowance

The NFL final-score worker is called only when it has work (see "Reproducible
critical schedules" below) and calls the provider only when at least one
game's durable retry time is due. Regular-season delayed
finals follow the same predictable 5/5/5/5/5/5/5/10/10/20/20/20/60/120/240-minute
sequence every week, with the 60-, 120- and 240-minute windows reserved for emergencies,
and playoff delayed finals use the same ladder. After the last window (the check 710 minutes after
kickoff) a game gets no more automatic checks: the overdue alert (6 hours after kickoff) and the
Commissioner's score button take over. Both
competition types become eligible 175 minutes after official kickoff. The
monthly balance does not change the normal cadence until 450 of the month's 500
credits are used (`LOW_BALANCE_USED_CREDITS`). From there the worker runs the
Lean or Minimal schedule instead (see "Low-balance score checking" below), and
pauses automatic checks only when the credits left would not cover the rest of
the month's official lines, so official line integrity is never traded for
faster grading. One paid response settles every due completed game it contains.
### Low-balance score checking

Past 450 of the month's 500 Odds API credits used, the worker runs one of two lighter schedules; each is a list of times after kickoff, so a game
mid-ladder when the schedule changes goes straight to the next time on the new list (nothing skipped, nothing checked twice):

| Schedule | Checks (minutes after kickoff) | Expected credits per slate\* |
| --- | --- | --- |
| Normal (until 450 used) | 175, 180, 185, 190, 195, 200, 205, 210, 220, 230, 250, 270, 290, 350, 470, 710 | about 15.5 |
| Lean | 175, 190, 205, 220, 235, 250, 265, 325, 445, 685 | about 5.9 |
| Minimal | 190, 210, 230, 250, 310, 430, 670 | about 4.5 |

\*The forecast model's figure at a 90% first-hour share (`expectedScoreChecks`); the Odds credits page prices the rest of the month with it.

Every score run, and every health check, decides the schedule afresh (`decideScoreTier`, `chooseScoreTier`): Normal under 450 used, or when
no credit reading was taken this month (credits renew on the 1st, UTC); from 450 used, Lean if its forecast for the game days left fits in
the balance minus the line need (the remaining 7 AM refreshes and lock-time fetches, plus a cushion of 5), otherwise Minimal; and paused only
when nothing is left after the line need. So it can step back up from Minimal to Lean as game days pass, and Normal returns with the next month.
A game the schedule says to leave alone is not checked and spends nothing; its retry timer moves to its next time (an hour on, when paused), so
the gate stops waking the worker for it. The Commissioner's "Run score check now" button ignores the schedule, checks every due game and
spends 2 credits a tap. Each run records its `tier`; the "new game finals by polling rung" chart counts Normal-schedule runs only, because
a rung is a place on a schedule's list. The Odds credits page's credit panel shows the schedule in force and why. Its month-end forecast is a
full-operations forecast: it always prices every remaining slate on the Normal schedule and never reflects a lower one.

Each successful score run records newly finalized games by ladder window. The
Commissioner grading panel aggregates those records and shows the percentage
of new finals captured by each window; a game is counted once, at the first
poll that safely records it as final.
A retry gap is the real gap between two checks. The worker stamps a game's retry timer from the gate tick it was
called for (the clock minute, every `SCORE_GATE_INTERVAL_MINUTES`), not from its own start a few seconds later; stamped from the
start, the timer was still running at the next tick, the game skipped it, and every 10-minute gap was really 20 (seen on the
Week 8 Sunday: 3:50, 4:10, 4:30 PM). `test/score-gate-replay.test.mjs` replays the gate tick by tick against the real
function. If the gate's cron schedule changes, change that constant with it.
Each run also records which check finalized each game (`details.finalGameRungs`), and the Commissioner
game inspector shows it for a finished game, beside how long after kickoff it was graded ("Graded: 3h 41m
after kickoff · check 4 of 16 (5-min window)"). Games graded before this was recorded, or by hand, show only
the time after kickoff. A "credit" on that page is one Odds API request unit: a score check costs 2, and the
day shown is the UTC day, so Sunday-night games count toward Monday.
The Bowl Pool gate wakes every 5 minutes inside Supabase (migration
`20261204010000_bowl_scores_backup_and_five_minutes.sql`, `bowl_sync_interval`), but invokes Vercel
daily outside the active season, about hourly during the 30-day pregame ramp-up,
about every 15 minutes on a bowl day before its kickoff, and every 5 minutes while
a bowl has kicked off and is not yet final (as quick as the NFL's scores).

Each provider response records the reported request cost and remaining balance;
older runs without cost headers use a conservative endpoint-cost estimate.
Commissioner → Connected Systems summarizes the last 30 days: observed credits,
finals imported, productive score checks, credits per final, and the seven-day
direction. Use that evidence—not guesswork—to adjust thresholds after real game
weeks. The two daylight-saving-safe pre-lock schedules remain installed, but
only the invocation that is actually 7:00 AM Eastern may call the provider.
The same card also shows calendar-month quota usage, a schedule-based month-end
forecast, source breakdown, and average tracked credits per elapsed
regular-season Sunday. The provider quota resets monthly, so the calendar view
is the planning view for
five-Sunday months; the rolling view is for efficiency comparisons.

The Bowl Pool is not part of this NFL allowance by default. Its schedule and
scores use ESPN. Only the explicitly enabled NCAAF Odds API fallback would share
the monthly Odds API quota.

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

## Running unattended for years

The yearly cycle runs on its own: on August 1 (Eastern) the score worker creates
the new season from last year's scoring-period template; each day in August and
September the bootstrap loads a complete, structurally validated schedule from nflverse; the
first run after the prior season is certified does the annual cleanup and opens
Survivor for every active player; the Bowl Pool season row is created by its own
dispatcher. Championships and season completion are recorded by database
triggers when the last period completes.

Kept forever: seasons, scoring periods, games, official lines, every graded
Pick'em and Survivor selection, championships, Bowl Pool records, email and push
delivery receipts, the final pre-kickoff save for each pick, the last spread per
game, and one turnover receipt per year. Removed: superseded pre-kickoff save
snapshots and preliminary spreads (at turnover), score backoffs, expired leases
and provider circuit state, PIN attempts after 24 hours, PIN incidents after 180
days, and sync runs, resolved alerts, and resolved schedule reviews after 180
days. The prune runs once a week, counted from the last prune the watchdog recorded (not from the day of the week, so a
missed run is made up on the next one). At this pool's size that is a few megabytes a year, far
inside the free database and storage limits.

Scheduled GitHub workflows (daily backup, smoke summary, rehearsals) are kept
enabled by **Keep scheduled workflows enabled**, because GitHub switches off
scheduled workflows in a public repository after 60 days without a commit. The
backup health check reads the public run list anonymously if its GitHub token
expires. The isolated test database (a free Supabase project that pauses after a week
without traffic) is kept awake by **Isolated project keep-alive**, a weekly `select 1`;
if it ever pauses, Supabase's email for that project is the sign, and the Isolated
database check turns red until it is restored from the Supabase dashboard.

Survivor always ends with a champion (co-champions for a same-week finish or
several survivors), so the annual turnover never stalls on it. A longer NFL
season is read from the schedule feed and its extra weeks are added before the
playoffs automatically.

Still needs a person, and alerts the commissioner by email when it does:

- **Provider plans and accounts.** Scores and spreads use The Odds API free tier;
  email uses Brevo; hosting uses Vercel Hobby and Supabase Free. A plan change or
  a lapsed account stops the affected job and raises the matching watchdog or
  uptime alert.
- **Runtime support.** The deployed app keeps running, but new deployments need a
  Node.js version that Vercel still supports (Node 22 reaches end of life in
  April 2027).

## App read load

The commissioner Grading page polls once per minute during live games, open
attention items, or the 15 minutes around kickoff; otherwise it polls every 15
minutes. The Standings page asks again every five minutes and the pool chat every
three. Hidden tabs never poll. On return the Standings refresh if the last load was
more than 30 seconds ago (at once while its error is showing) and the Grading page
refreshes at once. Browser tests pin every cadence with a fake clock
(`test/visual/polling.visual.spec.ts`).

A first load of the Standings or the Slate that fails (iPhone Safari cuts off or
suspends a request when a tab is backgrounded; a cold start can run long) is tried
once more by itself, 1.5 seconds later, before "taking too long to load" is shown;
the Slate's first request has the Standings' 15-second limit.

The Trophy Room's data is built once a minute and shared by every page open.

The Standings' and the Slate's first data read starts before the page's code has
arrived: a small inline script in `<head>` (`src/lib/early-read.js`) reads the
signed-in session and starts exactly the request the page will make, and the page
takes that answer instead of asking again (one request either way; anything
unusual falls back to the page's own request). The loading football's picture is
fetched once the page has started (`FootballWarmup`), not preloaded from `<head>`
where it competed with the page's code on a slow connection.
`node scripts/measure-board-vitals.mjs` measures the Slate's load, layout shift and
tap response on an emulated slow phone (see `docs/RESPONSE_COST_BASELINE.md`).

The functions run in Vercel's Portland region (`pdx1`, set in `vercel.json`), next
to the Supabase database (West US, Oregon). A player request makes 8 to 16
database calls, partly one after another; from Vercel's default Washington DC
region each call crossed the country (about 65 ms). Keep the two in the same
region if either ever moves.

Fluid Active CPU is modelled in `src/lib/vercel-usage-estimate.js` and calibrated
to Vercel's meter (Hobby limit 4 hours a month): over 4 hours on 2026-10-02, 3 h 16 m
on 2026-10-19 and 2 h 55 m on 2026-10-23, with 11 active players. After a large change
in player activity, read Vercel's Usage page and recalibrate
`PLAYER_SECONDS_PER_ACTIVE_DAY`. The Home standings route
does not run Survivor enrollment or elimination maintenance. Whole-season pick
queries paginate past PostgREST's 1,000-row cap, and activity timestamps are
best-effort and throttled to one write per player per 15 minutes per warm app
instance. Chat and settings reads do not write activity.

## Phone notification keys

Web Push is signed with one key pair (VAPID) that the server makes the first time anyone turns phone notifications on, and keeps in
`public.push_vapid_keys` (one row; only the service role can read it). Nothing is set in Vercel. Never copy the private key into source, logs
or a chat. To rotate the pair, delete that row: the next request makes a new one, but every phone's subscription was made against the old
public key, so each player must turn notifications off and on again on their phone. Do not rotate without a reason.

A phone the push service reports gone (HTTP 404 or 410) is removed from `push_subscriptions` the next time anything is sent to it; a temporary
failure leaves it in place.

## Quiet operations watchdog

The watchdog evaluates operations every fifteen minutes (migration
`20261030030000_background_job_cadence.sql`, to stay inside the Vercel
Fluid active-CPU allowance; its 35-minute heartbeat window absorbs one missed run) but alerts only when
commissioner action is likely required. It opens one incident per condition,
sends one notification for that incident (an email and, to each device the
Commissioner turned notifications on for, a phone notification that opens the
Commissioner Desk), and automatically resolves the
incident after recovery. A resolved condition can alert again if it genuinely
recurs. The two channels are independent: the alert counts as delivered when
either gets through, and the one that failed is listed under Commissioner ->
Health -> Recent warnings (so a lapsed Brevo key or a dead phone
subscription is noticed while the other channel still works). Only when both
fail is the notification retried, no more than every 30 minutes. A Commissioner
with no phone set up simply gets the email.
When the shared worker assessment finds real overdue line, scoring, or reminder
work alongside an unhealthy worker receipt, the watchdog first makes one normal
lease-protected recovery attempt. It keeps the low-balance score schedule, retry
backoff, delivery deduplication, and all existing database safeguards; it then
rechecks health and leaves the incident open if recovery did not complete.

The only alert conditions are:

- a game has passed line lock without an official line;
- final scores are due and the score worker is failed or stale for 45 minutes;
- a scheduled pool message is overdue or stuck sending;
- automatic score checks are paused for the month's credits while the NFL season
  is still on (`score-polling-paused`, critical: what is left would not cover the
  rest of the month's official lines, so NFL games are not graded automatically
  until the credits renew on the 1st or you use the manual button; this alert
  replaces the stalled-scores alert, which stays quiet while checks are paused).
  A warning, `score-polling-reduced`, says when the Lean or Minimal schedule is
  in force; every game is still graded then, only later;
- the full season schedule is still incomplete after August 15; or
- the certified annual turnover is blocked by unfinished prior-season work; or
- a required production cron/preflight check is missing.

Individual bad email addresses and the per-game retry cooldowns do not alert. Open incidents and a manual **Run watchdog now** control are visible
on the Commissioner overview.

The weekly-recap scheduler treats any already-saved recap record for the same
week as complete scheduling evidence. It does not rewrite historical copies,
and duplicate legacy records cannot prevent the normal reminder worker from
processing other due messages.

Email artwork is rendered by the reminder worker before delivery, then stored
in the public `email-artwork` Supabase Storage bucket under a content-addressed
path. Email opens fetch the immutable PNG directly from Storage instead of
invoking Vercel's recap-image renderer. A per-reminder manifest avoids rendering
again when a queued send retries. The Vercel image route remains for messages
sent before this change and as a delivery fallback if static storage is
unavailable. The bucket is public because recap PNGs have always been
email-accessible without a login; service-role credentials are required to
upload. Storage links are immutable, so bump the artwork render version when
changing the image renderer's output contract.

The renderer saves each image as a 256-color palette PNG (about two thirds
smaller than full-color, with no visible change), so emails load faster on a
phone connection. A regression test pins both the format and a size ceiling.

Automatic email-plan scheduling updates existing unsent occurrences and inserts
only genuinely missing ones. This deliberately avoids treating the partial
automation-key uniqueness guard as an upsert target; schedule reconciliation
cannot block the reminder worker or create a duplicate occurrence.

Once per Eastern day, the same leased watchdog also rechecks the external
configuration that can drift without a deployment: the deployed cron secret,
the zero-credit Odds API authentication endpoint, the configured active Brevo
sender, and an active Commissioner alert address. A failed check retries no
more than hourly and uses the existing deduplicated configuration incident.
The check sends no pool email and consumes no Odds API credit.

An external UptimeRobot monitor must also check
`https://pickemjb.vercel.app/api/health/automation` every five minutes. The
endpoint returns 200 when an authenticated, leased watchdog invocation has
recorded its durable heartbeat within the last 35 minutes, so bounded scheduler
delivery jitter does not create a false outage while a stopped worker cannot
silently report itself as healthy. Heavy diagnostic failures are
reported separately in Commissioner → Automation Health and do not poison this
liveness signal. This monitor is separate from the existing public-site
monitor.

The aggregate `/api/health/workers` contract is included in the deployment
smoke gate. UptimeRobot separately monitors `/api/health/workers/line-locks`,
`/api/health/workers/scores`, and `/api/health/workers/reminders` so its alert
identifies the affected worker. All are opaque; use Automation Health for
details. The required `/api/health/backup` monitor checks every five minutes. It
uses the existing server-only GitHub read token to inspect the latest completed
encrypted-backup workflow and returns 200 only for a successful run within the
last eight days. The wider window prevents a delayed weekly runner from causing
a predictable false alarm at the schedule boundary. It does not expose GitHub
details or require UptimeRobot's paid push-heartbeat feature.

## Reproducible critical schedules and launch preflight

Migration `20260818013000_rebuild_critical_automation.sql` established the
original critical schedules. The current schedule contract is in
`20261030030000_background_job_cadence.sql` and, for the score gate,
`20261102120000_score_polling_five_minutes.sql`: the guarded line-lock gate
checks every minute; the score gate checks every five minutes; reminder delivery
is gated every five minutes; reminder schedule maintenance runs every 30
minutes (at :05 and :35, five minutes after the 7:00 AM Eastern spread refresh
and the Tuesday 6:30 AM recap eligibility); the watchdog runs every 15 minutes;
and the Bowl gate checks every 5 minutes (since `20261204010000`). The NFL
pre-lock refresh keeps two daylight/standard-safe UTC schedules, with a runtime
Eastern-time guard so only the real 7:00 AM Eastern window spends a credit.

Migration `20260929070000_gate_reminder_dispatch.sql` gates reminder delivery
the same way as line locks: the five-minute cron runs
`dispatch_reminders_if_due()` inside Supabase and calls Vercel only when a
scheduled reminder is due or a stale "sending" claim needs requeueing, the same
rows `claim_due_push_reminders()` would act on. The watchdog still judges the
reminder worker only when reminders are due, so idle skips never raise alerts.
Score sync is gated too (`dispatch_score_sync_if_due()`, migrations
`20261030030000_background_job_cadence.sql` and `20261102120000_score_polling_five_minutes.sql`). Each run also performs season
rollover, week advancement, Survivor no-pick eliminations and the playoff
day-start eligibility snapshot, so the gate calls the worker when a final is due
(175 minutes after kickoff, past any retry timer), when a week is waiting to
open, when picks can be settled now (a no-contest game, or a final game with its
official line), at the next time-based duty the worker recorded after its last
run in `automation_dispatch_state.next_due_at` (the weekly handoff time, the
active week's final kickoff for Survivor eliminations, one minute into each
Eastern day of a playoff round, the next week's start), and at least once an
hour as a safety run. Before this, it woke every ten minutes around the clock
at about 180 ms of CPU a call with nothing to do.

Before opening Week 1—and after any deployment or secret rotation—run
**Commissioner → Launch preflight**. It reads rather than mutates. A passing
result proves the full cron definitions and Vault authorization, the deployed
cron secret matches Vault, the zero-credit Odds API authentication check can
see the NFL feed, Brevo can list an active configured PickemJB sender, and at
least one active Commissioner has a valid alert address. The same checks are
included in the Opening Week checklist. Launch Preflight also names the
selected Supabase server credential variable without exposing its value and
holds production in attention if only the compatibility fallback is active.

## Release validation and correlated failures

CI notes. Two checks decide for themselves whether a pull request needs them, reading the changed files from
GitHub's pull request API (no checkout, so none of the repository's gigabyte of history is downloaded): the
screenshot suite (Application quality) runs when a file under `src/`, `public/` or the screenshot, email-artwork
and build configuration changes, and the isolated database run (Isolated integration checks, the required
`database-lifecycle`) runs when `supabase/`, `src/`, `scripts/`, the integration, browser and helper tests, or the
package and workflow configuration changes. A pull request that only touches documentation, unit tests or screenshots
skips the database run, which GitHub counts as passing for the required check. If the file list cannot be read, both run.
Pushes to `main`, the weekly run and manual runs always run everything. Two workflows commit to a pull request's branch
for it (never to `main`), then start its checks again: the visual-baselines run (its Linux screenshots) and the isolated run's
`commit-types` job (a stale `src/lib/database.types.ts`); pull before committing locally afterwards. The isolated database is
shared between open branches; a run stands in for another branch's migration with an empty file in its own checkout and then
skips the types check, which runs again on `main`. Dependabot patch updates of npm packages
(every dependency in the pull request a patch) are set to auto-merge by `.github/workflows/dependabot-auto-merge.yml`
once the required checks pass; minor and major versions and GitHub Actions are never merged automatically. This needs
Settings, General, "Allow auto-merge" switched on; until it is, the workflow says so and the pull request waits for the
owner. The Supabase CLI's container images (used by the database-types check) are cached
by CLI version; a registry rate limit used to fail that check for hours. Playwright is pinned
on purpose: the screenshot job runs in the Playwright container of the same version, the Linux
baselines are recorded with its browser, and Dependabot ignores minor and major Playwright
updates (upgrade the package and both container tags together, then re-record the baselines
with the visual-baselines workflow; a test fails if they differ). `npm audit` at high severity
gates `verify`; Next.js is exact-pinned and moves with its security releases.
The screenshot job (`visual`, the slowest check, about ten minutes) runs on four workers and is skipped on a pull request that touches only tests, docs, migrations or scripts: a small `changes` job lists the changed files, and anything under `src/`, `public/`, the screenshot, e2e, helper and email-artwork tests, or the build, dependency and quality-workflow configuration runs it (every push to `main` runs it too). A skipped job counts as passing; `visual` is not a required check, `verify` and `database-lifecycle` are.

Pull requests run an isolated Chromium player flow in addition to the database
lifecycle rehearsal. The browser creates a disposable commissioner, signs in
with the real PIN path, reloads the saved session, verifies all account
controls, simulates one temporary profile failure, saves ATS and Survivor
picks, revises Survivor, and removes every fixture afterward. The harness
refuses the production Supabase project before making a request.

After Vercel reports a successful Production deployment, GitHub Actions retries
the canonical page and its five selected health contracts (availability,
automation, aggregate workers, backup, and Bowl Pool) for up to two minutes.
This proves the deployed environment—not merely the preview build—can use its
real dependencies. The manual workflow is also safe to run after a secret
rotation.

If several health contracts fail in the same smoke pass, treat them as one
likely shared-dependency incident. Check the deployment and Supabase server
authorization before changing individual schedules. The failed smoke output
lists only URLs and status codes; it never prints response bodies or secrets.

## Monthly upgrade rehearsal

During the first ten Eastern calendar days of each month, GitHub Actions checks
the canonical NFL schedule and runs on the first day that has no NFL game. The
calendar check includes preseason, regular-season, and playoff dates, makes no
Odds API request, and fails closed when the schedule feed lacks coverage for an
active football month. A successful completion marker prevents another
scheduled run that month. A failed scheduled attempt does not retry
automatically: use a manual rehearsal once the cause is understood, so one
fault cannot create a daily alert loop. Manual rehearsals remain available at
any time.

The selected run uses the confirmed isolated-test database, installs the latest
direct package versions without committing them, applies all migrations, runs the deterministic
full-season lifecycle drill, then runs lint and a production build. The rehearsal
does not deploy, alter production, or create player-site downtime. Moving it off
gamedays merely keeps optional CI load and failure alerts away from peak pool
usage. Its report is retained as a workflow artifact so an incompatible future
dependency is discovered before an urgent in-season upgrade.

## Weekly isolated live-week rehearsal

Every Wednesday, **Isolated integration checks** uses only the confirmed
isolated-test database to save and revise ATS and Survivor selections, finalize
a full slate, verify grades and preserved history, and perform the atomic
handoff to the next week. The rehearsal runs inside a database transaction and
always rolls it back, so it leaves no fixture records behind. It never calls
the Odds provider or Brevo and cannot run with production credentials.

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
count until marked reviewed. `STATUS_POSTPONED` is never automatic: the overdue-final alert
names the game and the Commissioner records the postponement. Players see "Final score
pending" on the game once it is overdue.
A team-less game is a problem at once for an ordinary bowl, but a College Football
Playoff game after the first round only within 36 hours of kickoff (it waits for
the earlier rounds), so launch day with the later playoff rounds still open is
healthy. The public monitor contract is `GET /api/health/bowl-pool`; it returns
only `ok` or `unavailable` and is safe to monitor externally.

The encrypted backup workflow restores and verifies the Bowl Pool tables in its
disposable PostgreSQL database. A restore that lacks Bowl Pool tables fails the
backup job even when the general database export is readable.

### Logos, every year

The site shows three kinds of team art. Each has one yearly check, listed again in the SOP index calendar.

**Automatic:** `.github/workflows/logo-refresh.yml` (`scripts/refresh-logos.mjs`) fetches the current bowl logos (from each bowl's
Wikipedia article, on the Friday two days before Selection Sunday) and NFL logos (from ESPN, on July 31). When any changed it
pushes them to a `logo-refresh-...` branch, records the Linux visual baselines on it, opens a pull request (GitHub emails the
owner) and starts its two required checks (`quality.yml` and `isolated-integration.yml` by `workflow_dispatch`, since a pull
request opened by a workflow starts none itself; this needs the repository setting "Allow GitHub Actions to create and approve
pull requests", on since 2026-12-02). Look the new logos over and merge. If the pull request cannot be opened, an issue says
where the branch is. A new bowl still needs its row in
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

To see either message before players do, open the Email center, open the email image studio and choose "Bowl Pool opening announcement" or "Bowl Pool last call": it shows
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
Set line. That line is official at once and is never replaced by a feed. The reminders' schedule for the whole season
(December 1 to January 27) is rehearsed by `test/bowl-season-calendar.test.mjs`,
and the database side (games kicking off one at a time, postponement,
cancellation, reschedule, reminder keys) by
`test/integration/bowl-pool-season-rehearsal.test.mjs` in the isolated workflow.
