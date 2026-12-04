# The watchdog, critical schedules, releases and rehearsals

Read when the watchdog alerts, before a release, or for the monthly and weekly rehearsals.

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
