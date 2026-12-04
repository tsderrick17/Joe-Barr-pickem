# Joe Barr Memorial Pick'em project reference

What must stay true in this application, across code changes, provider failures, NFL schedule changes, weekly progression,
playoffs and the annual rollover. `AGENTS.md` holds the short mandatory rules; this page and the topic files under
`docs/reference/` hold the detail behind them. Read this page, then only the topic files your change touches.

## Product in one paragraph

The application runs a private, season-long NFL pool with two related games.
Pick'em players select teams against a locked official spread. Survivor players
select one straight-up winner per regular-season scoring period without reusing
a team. The same Slate, schedule, final-score provider, audit system, and
commissioner controls support both pools, while scoring and history remain
separate.

## Topic files

| File | Covers | Read before changing |
| --- | --- | --- |
| [reference/architecture.md](reference/architecture.md) | system boundaries, where a response is shaped, request boundaries, environments and deployment | a route, an API shape, who can see what, release gates |
| [reference/players-and-privacy.md](reference/players-and-privacy.md) | sign-in, sessions, PINs, pick privacy | sign-in or what one player sees of another |
| [reference/pickem.md](reference/pickem.md) | Pick'em picks, limits, lines, grading, standings | Pick'em rules |
| [reference/survivor.md](reference/survivor.md) | Survivor picks, eliminations, champion | Survivor rules |
| [reference/weekly-lifecycle.md](reference/weekly-lifecycle.md) | a week from opening to handoff | lock, grading, recap or handoff times |
| [reference/playoffs.md](reference/playoffs.md) | day-start eligibility, race note, forfeiting | playoff rounds or forfeits |
| [reference/schedule-and-seasons.md](reference/schedule-and-seasons.md) | schedule import, postponements, corrections, extra picks, annual rollover, off-season | the schedule, disruptions, or the season's turn |
| [reference/bowl-pool.md](reference/bowl-pool.md) | the NCAA Bowl Pool end to end | anything in the Bowl Pool |
| [reference/notifications.md](reference/notifications.md) | email plans, reveals and recaps, phone notifications, Add to Home Screen | messages a player receives |
| [reference/automation.md](reference/automation.md) | workers, crons, provider polling, the watchdog, autopilot checks | background work |
| [reference/commissioner.md](reference/commissioner.md) | the Commissioner area and its pages | a Commissioner page |
| [reference/pages-and-ui.md](reference/pages-and-ui.md) | how player pages look and move (Pad, Season Snapshot, Trophy Room, clubhouse, haptics) | presentation only |

Elsewhere: [SOP index](SOP_INDEX.md) (operating procedures), [OPERATIONS.md](OPERATIONS.md) (production operations),
[VIEW_STATES.md](VIEW_STATES.md) (screenshot states), [DECISION_LOG.md](DECISION_LOG.md) (why each rule is what it is).

## Terminology

- **Season**: one annual pool, moving through `preseason`, `regular_season`,
  `playoffs`, and `complete`.
- **Scoring period**: a pool week or playoff round. Exactly one period may be
  active at a time.
- **Gameweek pin**: the immutable relationship between an NFL game, its
  original scoring period, and its original NFL gameweek.
- **Official line**: the spread captured at the game's configured line-lock
  time. It is never replaced retroactively by a later market line.
- **Settled week**: every game is final or formally resolved, every applicable
  pick is graded or voided, and the database can close the period atomically.
- **Default week**: the completed or upcoming period shown when a player first
  opens the site. This does not limit which completed weeks are accessible.
- **Void pick**: a retained audit fact that is excluded from active limits,
  scoring totals, championships, and Survivor team reuse. It is not a loss.

## Sources of truth

When investigating behavior, use this order:

1. `supabase/migrations/` for the current database contract.
2. `test/` for executable rule examples.
3. `src/lib/` and API routes for application orchestration.
4. This reference and accepted decisions in `docs/DECISION_LOG.md`.
5. Operational runbooks for human procedure.

The root-level numbered SQL files under `supabase/` describe the original
database build only. They are not the current migration stream and must never
be replayed.

## Documentation maintenance contract

Any change to a pool rule, lifecycle time, provider policy, privacy boundary,
manual control, database invariant, or deployment gate must update all three in
the same pull request:

1. the executable test demonstrating the new rule;
2. the topic file under `docs/reference/` that covers it, and the affected runbook; and
3. `docs/DECISION_LOG.md`, including the reason and superseded rule.

A new topic gets its own file and a row in the table above, not a paragraph in an unrelated file.
Use the [SOP index](SOP_INDEX.md) to find the correct operational procedure.
