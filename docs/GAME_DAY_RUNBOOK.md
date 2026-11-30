# Commissioner game-day runbook

This is the short, repeatable weekly checklist. Nothing here asks you to change
player picks or scores directly. For an alert or unusual condition, stop here
and use the [SOP index](SOP_INDEX.md); for guarded recovery steps, use the
[Commissioner recovery runbook](commissioner-runbook.md).

## Before the week opens

1. Open **Commissioner → Season Readiness**. Every regular-season item should
   be either **Ready** or **Later**. A red **Review** card tells you exactly
   what needs attention.
2. Open **Automation Health**. Confirm the most recent line lock and score
   sync are healthy. The normal regular-season and playoff cadences stay fixed
   until 450 of the month's 500 provider credits are used; after that the score
   worker switches to a lighter Lean or Minimal schedule to make the rest last
   (the Odds credits page says which, and why), and it pauses automatic checks
   only when what is left is needed for the official lines. Every game is still
   graded, and the "Run score check now" button always works.
   Connected Systems shows the rolling 30-day credits per
   imported final and the seven-day trend; use those measurements when deciding
   whether future polling thresholds should change.
   The daily configuration receipt should also be healthy; if it is not, use
   the single watchdog incident rather than repeatedly testing providers.
3. Confirm the next slate has games, kickoff times, and official line-lock
   times. International games should show their earlier schedule naturally.
4. Treat automatic full-schedule bootstrap and reconciliation as the primary
   schedule path. Use preview/import controls only for a diagnosed recovery;
   they retain the same validation and gameweek pins. Check the imported
   season rather than assuming a fixed number of regular weeks or games.

## Game day

1. Let the scheduled line lock run. The Slate turns official lines teal and
   exposes picks at kickoff without a commissioner action.
2. If an official line is unavailable at its scheduled lock, use the
   Commissioner line-lock review rather than changing game results. The audit
   trail records the outcome. A last-known line is accepted automatically only
   when it is no more than 24 hours old; anything older stays preliminary and
   triggers review.
3. If a game ends late or is suspended, do not repeatedly run score sync. The
   system checks at a measured cadence and Automation Health will flag a truly
   overdue final.

## If a score, schedule, or result changes

- **Official correction:** use the existing score reconciliation/control. The
  app recalculates affected grades atomically and posts a week-specific
  league-impact notice.
- **Postponed or cancelled / declared no contest:** the autopilot records it
  for you once ESPN has said so twice (ten minutes apart) and tells you by
  email and phone; Game day → Game exceptions has **Undo** while the week is
  open (and the buttons to record one by hand).
  - **Postponed:** every pick on the game opens again: the player's pick stays
    chosen, and they may move it to any game that has not kicked off. If ESPN
    reschedules it inside the same pool week it is put back on the schedule
    (picks stand, a fresh line locks on the new game day, anyone may pick it
    until its new kickoff). If it is still postponed when the week hands off,
    its picks are void (not losses) and the week does not wait for it. If
    ESPN reschedules it into a later week, it moves there: the picks left on
    it in its old week are void, and it can be picked in its new week. You
    are told at once; Game exceptions has **Undo move** until someone picks
    it in the new week.
  - **Cancelled / no contest:** affected selections are void, not losses;
    Survivor does not advance; the week does not wait for it.
- **Make it right with extra picks** (a game was abandoned, or something else
  cost a player a pick): Commissioner → Players → the player's card → **Extra
  picks** → Open. Choose the week, how many (+1 to +3) and a few words of why,
  then Give. The player sees a third place on their ticket (and the Big Board
  grows a Pick 3 column that week) and may use it or not; it is graded like any
  pick. **Take back** is there until the player has used them. Everything is
  recorded with your reason. Regular-season weeks only.
- **Moved kickoff:** allow canonical schedule reconciliation to apply an
  unlocked timing-only move. The new lock time governs availability;
  previously selected eligible picks remain attached and may be changed while
  still open. A locked, settled, re-paired, or cross-period change is
  quarantined for commissioner review instead of being forced through.

## Weekly close

1. Check Automation Health after the final game grades.
2. The major recap becomes eligible Tuesday at 6:30 AM Eastern and sends once
   every result is trustworthy. If it is late, distinguish an unsettled week
   from a reminder-delivery failure before intervening.
3. The next period is manually selectable on the next Eastern day when its
   slate is loaded. The default view normally changes Wednesday at 3:00 AM
   Eastern and at least 24 hours after settlement, unless the next kickoff is
   less than 24 hours away.
4. Confirm the completed week remains available in the archive/week selector;
   changing the default never hides historical weeks.

The live operations map shows this as a separate **Week handoff** gate during
the regular season. In the playoffs it becomes **Round handoff** or **Season
finish**. A red gate identifies the exact final, grade, timestamp, or disruption
holding the transition; never force the next period past that gate.

## Player email rhythm

- Selection reminders run Sunday at 11:00 AM, 3:00 PM, and 6:00 PM Eastern,
  then Monday at 5:00 PM Eastern. Players control the first two individually;
  Sunday and Monday primetime share one choice.
- A reminder is sent only when the player still owes a selection and a legal
  unstarted game remains.
- Public-pick updates send only after the represented kickoff and only when at
  least one player selected one of those games. An empty window is recorded as
  suppressed rather than retried.
- Tuesday recap subjects name the completed week, Wednesday Slate subjects name
  the incoming week, and playoff reveals name the round, matchup, and represented
  game date.
- During playoffs, Regular receives one recap after each game day is final and
  graded. It names eliminations and any champion crowned. Full Card additionally
  receives one public receipt at every kickoff; only truly simultaneous games
  share a receipt, and later selections remain private.

## Recovery

The daily encrypted database backup is a last resort. It keeps a daily export
for the newest 30 days and Monday's export for 90 days. Do not restore a backup to diagnose an ordinary late score;
use the audit controls first. For a genuine recovery, pause edits, preserve the
current audit record, and restore only into a test project before considering a
production recovery.
