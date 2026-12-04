# Score checking and the Odds API allowance

Read before changing how often finals are checked or how credits are spent.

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
