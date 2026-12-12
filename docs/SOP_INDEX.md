# Standard operating procedure index

Changing how something looks? Start with [View states](VIEW_STATES.md): every
view and state has an exact-match screenshot test, and the file explains how to
refresh the baselines after an intended change.

This page routes a commissioner or future coding session to the correct
procedure. Scheduled automation is the normal operator. Manual actions are
guarded recovery tools for a specific observed condition.

## Routine calendar

| When | Expected automatic behavior | Human check |
| --- | --- | --- |
| Preseason | Create the new preseason, validate the complete feed, add any required regular weeks, then import and pin every game | Review Season → Season readiness checks and bootstrap status |
| Before the first lock | Refresh schedule/spreads and prepare due official lines | Run the Opening Week checklist (Season → Season readiness checks) and Launch preflight (Game day → Checks and manual runs); confirm the production, heartbeat, line-lock, score, reminder, backup, and Bowl Pool monitors are green |
| At each line lock | Save the official spread for the due game | Act only if health or watchdog reports a missing line |
| Three hours after kickoff onward | Poll eligible unfinished games and grade verified finals | Avoid repeated manual polling |
| Daily | Recheck cron authorization, Odds access, Brevo sender, and Commissioner alert delivery configuration | Act only if the watchdog opens one drift incident |
| Tuesday, 6:30 AM Eastern | Send the weekly recap once all results are trustworthy | Check reminder health if the recap is late |
| Tuesday, 7:30 AM Eastern (season and Bowl Pool) | The watchdog sends the Commissioner one weekly note by email and phone: "All good", or each thing to look at (lines locked, finals, grading, recap, incidents, warnings, credits, next week) | Read it; act only on a "!" line. A "?" line could not be checked: look on Health |
| Wednesday, 3:00 AM Eastern | Default to the next usable week after the 24-hour display minimum | Confirm the prior week remains available |
| Wednesday | Rehearse one complete save, revision, scoring, and week-handoff cycle in isolated-test | Review only a failed workflow |
| Daily, 09:17 UTC | Export, encrypt, restore-check, and retain a database backup | Review only a failed workflow or backup-health alert |
| First eligible non-gameday in the first ten Eastern dates of each month | Run one isolated dependency/migration/lifecycle rehearsal | Review a failure, then use a deliberate manual retry; scheduled attempts do not repeat that month |
| Super Bowl graded | The season phase becomes off-season: workers go idle, players see the closed page | None; do not re-enable anything |
| December 1 (Eastern) | The Bowl Pool window opens: the dispatcher starts calling the Bowl worker | Check Bowl readiness once the schedule is imported |
| 8 AM Eastern on a Bowl game day | The Bowl line locks (teal) | Act only if health reports a started game missing a locked line |
| August 1 onward | Create the next blank season, certify the prior season, run guarded annual cleanup once, then import the complete schedule | Review Schedule only if turnover lists a blocker or bootstrap remains incomplete |
| August, once the schedule is imported | The logo refresh fetches the NFL team logos (from July 31) and merges them itself once every check passes; a new or much-changed logo waits for the Commissioner | Look at the Survivor board; merge or fix a logo pull request left open ([operations/bowl-pool.md](operations/bowl-pool.md#logos-every-year)) |
| December, once the Bowl schedule is imported | College team colours refresh from ESPN by themselves; the logo refresh fetches the bowl logos (from the Friday before Selection Sunday) and merges them itself once every check passes; a new or much-changed logo, or a changed picture of a non-Bowl screen, waits for the Commissioner | Check the Bowl ticket's pennants; merge or fix a logo pull request left open ([operations/bowl-pool.md](operations/bowl-pool.md#bowl-logos-every-december)) |

## Choose the right procedure

### Normal weekly operation

Use [GAME_DAY_RUNBOOK.md](GAME_DAY_RUNBOOK.md). It covers readiness, line lock,
score sync, recap, default-week handoff, and the safest recovery order.

### A score is late, wrong, or disagrees with the provider

Use **Commissioner → Final Score Check** once after the two-hour-fifty-minute window.
If a saved final disagrees with the provider, run **Final Score Reconciliation**
and follow the audited correction procedure in
[commissioner-runbook.md](commissioner-runbook.md). Never type an estimated
score or repeatedly poll a failing provider. A game still not final more than
three days after kickoff (the provider no longer has it) is the one case where
the Commissioner types a verified final: see "Provider down or account lapsed
for more than three days" in the runbook.

### A kickoff moves or a game is postponed, cancelled, or no contest

Let normal schedule reconciliation apply an unlocked timing-only correction.
If the change is quarantined or the NFL officially disrupts the game, use
**Commissioner → Game Exceptions** and follow the disruption section in
[commissioner-runbook.md](commissioner-runbook.md).

### A player needs to be made whole (an abandoned game, a lost pick)

Give extra picks: **Commissioner → Players →** the player's card **→ Extra picks**. See "Make it right with extra picks" in
[GAME_DAY_RUNBOOK.md](GAME_DAY_RUNBOOK.md).

### An official line is missing

Check Health and the watchdog incident. Use **Check official spread
locks** once. Preserve a line that already locked; do not substitute a later
market line after the deadline.

### The new season or full schedule is not ready

Read the **Schedule** panel and run **Run automatic check now**. If the provider
still validates a complete schedule but automation cannot finish, use the
preview-first full-schedule recovery controls. See the automatic handoff section
of [operations/season-and-playoffs.md](operations/season-and-playoffs.md#automatic-season-handoff).

### A run was stopped by its deadline, or a worker looks idle

A run past its deadline stops at its next checkpoint; the database lease is kept until it expires, so the next run is safe. See [WORKER_STAGES.md](WORKER_STAGES.md) for each stage and what is safe to repeat. In the off-season a worker is idle on purpose (see [operations/season-and-playoffs.md](operations/season-and-playoffs.md#off-season-mode)).

### A weekly or annual transition appears stuck

Run the read-only Season readiness checks (Season) first. Confirm every game and
applicable pick is settled before any corrective action. Never force a status past a pending line, grade, or
disruption review.

### Automation or provider calls keep failing

Read the quiet watchdog incident and Health. Respect the displayed
cooldown. Emergency controls can bypass cooldown timing only; they retain the
lease, quota, pin, and atomic safeguards. See [operations/watchdog-and-releases.md](operations/watchdog-and-releases.md).

### Reminder or recap delivery is late

Open **Commissioner → Reminders**, check the scheduled delivery and provider
receipt, and send only the safe test email when diagnosing configuration. The
Tuesday recap waits for accurate results, so first distinguish an unsettled
week from a delivery failure. A receipt marked **suppressed** means an automatic
public reveal had no represented selections; it is not a failed delivery.
Multiple valid messages may send on the same day, especially during playoffs.

Automatic selection reminders are grouped into three player choices: Sunday
11:00 AM, Sunday 3:00 PM, and Sunday 6:00 PM plus Monday 5:00 PM. Empty public
reveal windows appear as intentionally suppressed and require no action. The
Reminders page edits future standard wording and shows receipts; it does not
create one-off scheduled pool messages or alter the automatic timetable.
Regular includes the daily playoff recap after final grading. Players who have
weekly recaps enabled receive those playoff round summaries too; the legacy
dedicated playoff-recap choice remains honored for custom plans. Full Card adds
every playoff kickoff reveal; exact simultaneous kickoffs share one message.

### A migration changes the database schema

The isolated workflow regenerates the database types and fails the pull request if `src/lib/database.types.ts` is out of date. Run the isolated workflow manually with `write_database_types` to download the new file, commit it, and see [reference/architecture.md](reference/architecture.md#request-boundaries). If the container registry rate-limits the runner the script retries; a re-run also clears it.

### A deployment changes database behavior

Follow [supabase-github-cutover.md](supabase-github-cutover.md). Add a new
timestamped migration, apply it to isolated-test, run the relevant database and
lifecycle tests, dry-run production, then apply through the guarded workflow.

### A release or dependency upgrade is risky

Use [isolated-integration-tests.md](isolated-integration-tests.md) for the
full-season drill and [operations/watchdog-and-releases.md](operations/watchdog-and-releases.md#monthly-upgrade-rehearsal) for the monthly upgrade
rehearsal. A failed scheduled monthly attempt sends a real workflow failure
notice; diagnose its isolated report before manually retrying. The schedule
does not repeatedly rerun a failed attempt that month. Never turn a rehearsal
result into an automatic production upgrade.

### The site is unavailable

Check the public health endpoint and hosting/database status. Follow
[uptime-monitoring.md](uptime-monitoring.md). Availability alerts and pool
integrity alerts are intentionally separate. After a deployment, also open
GitHub Actions → **Production smoke gate**; it records the status of the site
and its selected availability, automation, aggregate-worker, backup, and Bowl
Pool contracts without exposing their response bodies. Check the separate
UptimeRobot probes for individual workers and settlement freshness.

### The site works but automation heartbeat is down

Open UptimeRobot's **PickemJB automation heartbeat** incident, then check
**Commissioner → Health** and the watchdog receipt. A non-200
response at `/api/health/automation` means no authenticated, leased watchdog
invocation has recorded its durable receipt within 35 minutes; it does not mean
the player-facing site itself is unavailable. A diagnostic failure after that
receipt appears in Health as an actionable incident rather than
turning the liveness monitor red.

### A specialized worker monitor is down

Open the matching **PickemJB line-lock workers**, **PickemJB score workers**, or
**PickemJB reminder workers** incident, then open **Commissioner → Automation
Health**. Recover only the named worker; do not manually run every job.

### Several health monitors fail together

Treat simultaneous failures as one likely shared-dependency incident until
proven otherwise. Check **PickemJB production** and the latest **Production
smoke gate** first. If the public site works but the internal contracts fail,
run Launch Preflight and inspect Supabase server authorization before touching
cron schedules, reminders, line locks, or score jobs individually.

### The encrypted-backup health monitor is down

Open GitHub Actions → **Encrypted database backup**. The health endpoint is
green only when the latest completed run succeeded recently; that workflow
uploads its artifact only after the decrypt-restore-and-row-count check
(`scripts/backup-verify.mjs`). Correct the reported failure, then rerun that
workflow once.

### A backup or disaster recovery is required

Follow the Restore runbook in the backup section of [operations/backups-and-smoke.md](operations/backups-and-smoke.md#restore-runbook). Restore into an
isolated project first, preserve the current audit trail, and treat production
restore as a last resort.

### Signed-in controls disappear or the page looks half signed in

Refresh once. A valid saved session should show **Commissioner** (for the
commissioner), **Notifications**, **Sign out**, and the player's name. An
expired or invalid session must return to PIN sign-in. If the page still shows
pool data without account controls, treat it as an authentication regression:
do not change player records or RLS policies. Check `/api/profile`, the shared
session helper, and the latest production deployment, then use the release
procedure in [commissioner-runbook.md](commissioner-runbook.md).

## Escalation rule

Stop automation or request manual review only when the system identifies an
integrity condition it cannot safely resolve. A late provider response,
intentional cooldown, or single bad recipient is normally a wait/retry state,
not an emergency.
