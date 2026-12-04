# Automation safety, the watchdog, and the autopilots

Read before changing a worker, a cron, provider polling, the watchdog, or an autopilot check.

## Automation safety and efficiency

- Scheduled and commissioner-triggered mutation paths claim the same
  token-owned execution lease. A duplicate run exits instead of overlapping.
- Reminder workers claim at most three due messages per pass. An interrupted
  claim is reclaimed only after 20 minutes and only when no recipient receipt
  exists, preventing both a stranded queue and uncertain duplicate delivery.
- The NFL score worker is called by a database gate only when it has work (a
  final due, a week to open, picks to settle, its recorded next handoff,
  Survivor or playoff day-start time, or the hourly safety run) and spends no
  provider credit unless a game's durable retry time is due. Regular-season and playoff games
  become eligible 175 minutes after official kickoff and use the same fixed
  5/5/5/5/5/5/5/10/10/20/20/20/60/120/240-minute delayed-final sequence, with
  the 60-, 120- and 240-minute windows reserved for emergencies. After the last window no more
  automatic checks follow (the overdue alert and the Commissioner's button take over). The database gate wakes the worker every five minutes. A retry gap is the real gap between two checks:
  a game's retry timer is its next time on its tier's list of times after kickoff, counted from the gate tick the run was called for, not from the run's start a few
  seconds later (`nextScoreCheckTime`, `SCORE_GATE_INTERVAL_MINUTES`; test `score-gate-replay.test.mjs`).
- Remaining credits do not change the normal cadence until 450 of the month's 500 credits are used
  (`LOW_BALANCE_USED_CREDITS`). Then the worker runs a Lean or Minimal list of times instead (`score-polling-tier.js`,
  decided every run from the month's usage and what the rest of the month needs: the remaining line requests plus a cushion, and each
  schedule's forecast for the game days left), and pauses automatic checks only when the balance would not cover the lines. A reading from an earlier month,
  or none, means Normal. The manual button always works. See "Low-balance score checking" in docs/operations/score-checking.md. Every paid response can
  settle all due completed games it contains. The Bowl dispatcher checks every
  15 minutes but calls the app only when its seasonal schedule says work is due.
- Provider response headers feed a 30-day Commissioner efficiency summary of
  credits, imported finals, productive checks, credits per final, and the
  seven-day trend. Only the real 7:00 AM Eastern pre-lock window may spend the
  schedule-refresh credit, even though both DST-safe cron entries remain.
- The Commissioner grading dashboard combines score-polling credits per settled
  game and pooled-kickoff-to-accepted-final latency by game-time slate, with
  separate labeled axes. Its credits-per-game trend is weighted by games over
  the current and prior 14 Eastern calendar dates. Incomplete slates and
  ambiguous or missing polling attribution are excluded from that cost trend;
  separate game- and period-level latency charts are not shown in this card.
  Its selected-period game rows also supply the IDs for the locked-line read;
  see the [request-count note](../history/GRADING_READ_OPTIMIZATION.md). This does not
  change grading, provider polling, or player-visible data.
- The Commissioner's Odds credits page also reports calendar-month quota usage,
  scheduled month-end forecast, source breakdown, and average tracked credits
  per elapsed regular-season Sunday. This is the planning view for the
  provider's monthly reset; the 30-day view is strictly
  an efficiency trend. Bowl Pool schedule and scores use ESPN by default and
  do not consume NFL Odds API credits unless the NCAAF fallback is explicitly
  enabled.
- Schedule-provider failures use a circuit breaker and shared cooldown. Manual
  commissioner override may bypass timing, but not authentication, leases,
  pins, or atomic validation.
- Mutations are idempotent or retry-safe. Imports validate before writing;
  rollover returns the existing result; line locking and scoring operate only
  on due records.
- A problem a worker works around (a skipped save, an ESPN game that vanished,
  a failed alert receipt) goes through `noteOperationalWarning(job, message,
  details)` in `src/lib/operational-warnings.ts`: it writes the log line, saves
  one row per job and wording to `operational_warnings` (service role only;
  repeats are counted, rows quiet for 30 days are dropped) through
  `record_operational_warning`, and sends a Sentry warning once, again only after
  12 quiet hours. It never throws. Commissioner -> Automation shows the last
  week's warnings. Request routes, health probes and the season-phase fallbacks
  keep plain log lines because they run on every view.
- When the watchdog proves a critical worker is unhealthy while it has real
  due work, it makes one lease-protected recovery attempt through that worker's
  normal line-lock, score, or reminder path. It immediately rechecks the saved
  result; an incomplete recovery remains an actionable incident rather than
  being reported as healthy.
- Operational logs and delivery receipts are retained and reviewed separately
  from permanent competitive history.
- Once per Eastern day, the leased watchdog reuses Launch Preflight's
  zero-credit external checks for cron authorization, Odds access, the active
  Brevo sender, and a Commissioner alert address. A failed daily check retries
  no more than hourly and becomes one deduplicated configuration incident.
- Launch Preflight also reports the name—not the value—of the selected
  Supabase server credential. Production is healthy only when the managed
  `SUPABASE_SERVICE_ROLE_KEY` path is accepted. A working compatibility
  fallback remains available for isolated/local recovery but opens a drift
  incident in production instead of silently becoming authoritative.
- The public automation heartbeat proves that an authenticated, leased
  watchdog invocation reached the database and recorded a durable run receipt.
  Its 35-minute freshness window absorbs bounded five-minute cron and
  serverless delivery jitter while retaining a finite outage signal.
  It is intentionally written before the watchdog's heavier diagnostics,
  provider checks, alert delivery, Bowl readiness, and cleanup. Those failures
  remain visible as failed watchdog runs and actionable incidents, but cannot
  make an otherwise running scheduler flap the external liveness monitor. A
  failure before the durable receipt still fails closed.
- A weekly storage guardrail runs through the protected Monday watchdog and
  removes only routine `sync_runs` plus resolved watchdog and schedule-review
  incidents after 180 days. The certified annual cleanup may additionally
  remove superseded pre-kickoff save snapshots and redundant preliminary
  spreads from the completed season. Final save snapshots, picks, final scores,
  official lines, championships, and email receipts are never part of cleanup.
  During the live season, repeated unchanged preliminary spreads are stored at
  most once per Eastern day.

## Action-only watchdog

The watchdog evaluates frequently but opens one incident and sends one alert
only when commissioner action is likely required:

- a game passed line lock without an official line;
- final scores are due and the score worker is failed or stale for 45 minutes;
- a scheduled pool message is overdue or stuck sending;
- the full schedule is still incomplete after August 15; or
- a required production cron/preflight condition is missing.

Individual bad email addresses and intentional provider cooldowns do not alert.
An incident resolves automatically after recovery and may alert again only if
the condition genuinely recurs.

## Autopilot checks the watchdog runs

- The Commissioner's Tuesday note (`src/lib/weekly-commissioner-note.js` rules, `weekly-commissioner-note-send.ts` reads): sent by the watchdog
  every Tuesday from 7:30 AM Eastern while the season or the Bowl Pool is on, once a week (its send recorded on the watchdog run's
  `details.weeklyNote` before it goes out), by email and phone; unreadable parts say "?" and are never called fine. Health → Weekly note
  sends a preview (`POST /api/admin/weekly-note`) without recording it. Its week-ahead line names the first of the active week and the next one
  to open that still has games to kick off (`weekAhead`): on Tuesday the week just played is still active with none left, which is not "no games
  loaded"; only a week still to open with no games is flagged. It also has a free-limits line: a tick when every account is under 80%, a line to
  look at for each one past it, "?" when they cannot be read.
- Free-limit warnings (autopilot 4, `src/lib/free-limit-warnings.js`): the watchdog reads the accounts (`loadAccountCapacity`) every six hours and
  tells the Commissioner by email and phone, at most once an Eastern month per account, about any account at or past 80% of a known free limit,
  with its figures. An account with no reading or no known limit is never guessed at. The month's warned accounts are kept on the watchdog run
  (`details.freeLimits.warned`), written before the warning goes out. Nothing paid is ever turned on.
- Week 1 readiness (autopilot 3, `src/lib/opening-readiness.js`): in Eastern August and September the watchdog looks every six hours for Week 1's
  first line lock (the earliest lock of a playable Week 1 game). From seven days before it, it runs the opening-week checklist
  (`loadOpeningWeekChecklist` in `src/lib/opening-week-load.ts`, which folds in season readiness and the full live launch preflight, the same read
  as the Season page) and sends the Commissioner one result by email and phone. If that result was not all ready, it runs once more from a day
  before the lock. Each run goes out at most once a season, recorded on the watchdog run (`details.openingReadiness`) before it is sent. Read-only.
  A failed read keeps what was already sent, so nothing goes out twice.
