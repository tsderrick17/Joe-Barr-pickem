# Uptime monitoring

UptimeRobot is an independent alarm system. It monitors eleven selected public,
opaque health contracts and one page-content check; the app also exposes an
aggregate worker contract for deployment smoke checks. The page-content check
does not replace the health contracts.
The live monitor count is shown under **Commissioner → Connected systems**,
while UptimeRobot remains the source of truth for exact monitor names, URLs,
contacts, and current incidents.

## Required health monitors

| Monitor | URL | A 200 proves | Where to diagnose a failure |
| --- | --- | --- | --- |
| PickemJB production | `https://pickemjb.vercel.app/api/health` | The deployment can reach the production database with both player-facing and server authorization | Vercel deployment/logs, then Supabase status |
| PickemJB automation heartbeat | `https://pickemjb.vercel.app/api/health/automation` | An authenticated, leased watchdog invocation recorded a durable run receipt within the last 35 minutes | **Commissioner → Automation Health** and the watchdog worker heartbeat |
| PickemJB line-lock workers | `https://pickemjb.vercel.app/api/health/workers/line-locks` | Official line locking is healthy independently | **Commissioner → Automation Health** and line-lock worker logs |
| PickemJB score workers | `https://pickemjb.vercel.app/api/health/workers/scores` | Final-score processing is healthy independently | **Commissioner → Automation Health** and score-worker logs |
| PickemJB reminder workers | `https://pickemjb.vercel.app/api/health/workers/reminders` | Reminder processing is healthy independently | **Commissioner → Automation Health** and reminder-worker logs |
| PickemJB encrypted backup | `https://pickemjb.vercel.app/api/health/backup` | The latest encrypted-backup workflow completed successfully and passed its restore check within two days | GitHub Actions → **Encrypted database backup** |
| PickemJB Bowl Pool | `https://pickemjb.vercel.app/api/health/bowl-pool` | Bowl schedule, participation, grading, and Bowl Pool automation are available (and remains healthy with placeholders before launch) | **Commissioner → Automation Health** and Bowl Pool worker logs |
| PickemJB settlement freshness | `https://pickemjb.vercel.app/api/health/settlement` | No game remains unsettled more than six hours after kickoff | **Commissioner → Automation Health** and score-worker logs |
| PickemJB official lines | `https://pickemjb.vercel.app/api/health/lines` | Every game past its lock time has an official line, and no game locking within three hours is without a captured line (it would lock as a pick'em) | **Commissioner → Automation Health**, the line-lock worker logs and the odds provider quota |
| PickemJB weekly recap | `https://pickemjb.vercel.app/api/health/recap` | The Tuesday recap for the latest fully settled week was sent (or deliberately cancelled) within three hours of its due time | **Commissioner → Reminders** and reminder-worker logs |
| PickemJB week handoff | `https://pickemjb.vercel.app/api/health/week-handoff` | A fully settled and graded week handed over to the next one within two hours of its scheduled time (a postponed game or a game still being played is a documented hold and does not alarm) | **Commissioner → Automation Health** and score-worker logs |
| PickemJB home page content | `https://pickemjb.vercel.app/` (keyword monitor) | The home page is served and still contains the text "Lead Pipe Locks"; alerts when the text is missing | Vercel deployment and the latest production build |

Use HTTP/S monitors and treat a non-200 response, timeout, or missed heartbeat
as down. Check intervals: five minutes for the core production, line-lock,
score and reminder monitors; fifteen minutes for the automation heartbeat;
thirty minutes for settlement, Bowl Pool and the three pool-integrity monitors
(official lines, weekly recap, week handoff); sixty minutes for the backup;
five minutes for the home page content check, which is a static page served
by the CDN (each well inside its own grace window; every check that reaches a function
costs Vercel CPU, and on 2026-10-30 the probes were 36% of it). Configure both outage and recovery
notifications. Keep the Commissioner alert destination current.

To save Vercel CPU, a healthy answer from the slower-changing probes is cached
at Vercel's CDN, so most five-minute checks never start a function: automation
heartbeat for 20 minutes, the line-lock worker probe (and the all-workers probe)
for 10 minutes, the reminder worker probe for 15, the score worker probe for 25
(each inside its own 12, 20 and 45-minute grace), settlement and Bowl Pool for an
hour, backup for six hours, official lines for 15 minutes, the weekly recap for an
hour and the week handoff for 30 minutes. Vercel's CDN keeps a copy per region and the
monitors check from several places, so a window saves fewer calls than its
length suggests. Each window sits well inside that
probe's own grace period. A failing (503) answer is never cached, and the core
`/api/health` probe always runs live. A newly failing signal can therefore show
up to one cache window later than before.

Every probe answers within 20 seconds (`src/lib/health-probe-limit.ts`), inside UptimeRobot's
30-second timeout: a check still waiting on the database or a provider is abandoned
and answers 503, and each route stops at 25 seconds as a backstop. A probe that
could not answer, or took more than 5 seconds, is saved under **Commissioner →
Automation** (job "Health checks") and reported to Sentry, so the reason outlives
Vercel's one-hour Hobby log. An UptimeRobot "Connection Timeout" therefore means
Vercel itself did not answer; a stalled database shows as a 503 with a saved
warning.

All eleven endpoints deliberately return only HTTP 200 or 503. They never expose
database names, worker details, GitHub details, application secrets, or player
information. Do not weaken that opacity to make an external status page more
descriptive.

The settlement monitor allows six hours after kickoff for score-provider and
grading delay. The worker freshness windows include bounded cron-delivery grace: 12 minutes
for line locks, 45 minutes for score checks, and 20 minutes for reminders. The
watchdog runs every fifteen minutes and its heartbeat allows 35 minutes: that absorbs one missed run
and bounded scheduler and serverless delivery jitter while still reporting a genuinely stopped
scheduler within seven five-minute monitor intervals.

The critical-worker public probe also uses a ten-minute failure debounce. A
single transient unhealthy evaluation is recorded but remains HTTP 200; the
probe returns HTTP 503 only if the unhealthy state persists for ten minutes,
and returns to HTTP 200 on the first healthy evaluation.

## What each monitor does not prove

- The production check proves core availability, not that every background job
  is progressing.
- The automation heartbeat proves the watchdog is running, not that all
  critical workers are healthy.
- The worker heartbeat proves recent execution, not that the provider has
  already published a late final. Before the first line-lock deadline of a
  slate, the line-lock heartbeat is intentionally not required.
- The backup heartbeat proves the latest completed export, encryption, and
  restore check; it does not replace a deliberate isolated restore rehearsal.
- The Bowl Pool heartbeat proves the Bowl Pool contract is available; before
  the launch gate it intentionally stays healthy with placeholder data.
- The three pool-integrity monitors prove outcomes, not jobs: that games got
  their official lines, that the Tuesday recap went out, and that a finished
  week moved on. They stay healthy when there is nothing to check (off-season,
  a week still being played), and they report only after the work was due plus
  a grace (20 minutes for a line, 3 hours for the recap, 2 hours for the
  handoff) so a late provider or one missed job run never wakes the
  Commissioner. Their detail is written to the server log, never to the
  monitor; read it in Vercel's logs for `Pool integrity check`.

This separation matters: one red monitor should identify the failed layer
without turning an ordinary provider delay into a whole-site outage.

## Incident sequence

1. Open the specific incident and record which URL is failing, and whether
   UptimeRobot says 503 or "Connection Timeout".
2. Confirm whether the production health monitor is also down.
3. Look under **Commissioner → Automation** for a "Health checks" warning at
   that time: it names the probe and whether it timed out or failed.
4. Use the diagnosis location in the table; do not manually run every job.
5. Recover only the named layer through the guarded Commissioner or GitHub
   control.
6. Confirm the endpoint returns 200 and UptimeRobot records the recovery.
7. If multiple internal monitors fail together, check shared server
   authorization before changing schedules. A valid-looking website can still
   have stale automation credentials.

The GitHub **Production smoke gate** checks the canonical page and five selected
contracts after a successful Vercel production deployment: availability,
automation, aggregate workers, backup, and Bowl Pool. It does not replace the
separate line-lock, score, reminder, or settlement monitors. Its retry window avoids a
false alarm while the alias settles. If two or more contracts remain red, the
run labels the result as a likely shared deployment or authorization problem;
it does not imply that each worker independently broke.

The automation heartbeat uses a constant-size worker row that updates in place
as soon as an authenticated, leased watchdog call records its durable run
receipt. Later diagnostic failures are stored as failed watchdog runs and
actionable Commissioner incidents, but do not create a false liveness outage.
If the scheduler, authorization, lease, or database write is unavailable
before that receipt, the monitor still fails closed. TLS errors from a local
command-line client (such as Windows Schannel) are client environment failures,
not application health results; UptimeRobot remains the external TLS authority.
Monitor records do not consume Odds API credits or create growing pool-history
tables.
