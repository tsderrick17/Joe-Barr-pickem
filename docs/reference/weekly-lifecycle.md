# The weekly lifecycle

Read before changing when a week opens, locks, grades, recaps or hands off.

## Weekly lifecycle

All operational times below are `America/New_York` and therefore remain stable
across daylight-saving changes.

1. The next period becomes manually selectable at midnight on the next Eastern
   calendar day after the prior period's final result settles. If its slate is
   loaded, picks may be made immediately.
2. Preliminary schedule and spread refreshes run before games lock. Each game
   carries its own kickoff and line-lock timestamps; international games can
   therefore lock earlier without special commissioner action. A game played
   abroad also carries its city and country (games.venue_city, venue_country),
   saved after every schedule import (the season bootstrap) and reconciliation.
   Every game the feed marks neutral-site is looked up on ESPN by its ESPN id
   (ESPN's venue city and country), so a new city abroad is picked up with no
   change here, and a feed that names the wrong stadium is corrected; ESPN is
   asked once per game (not again once a place is saved). When ESPN cannot be
   reached, the feed's stadium name is matched against the list in
   `src/lib/international-venues.js`; a neutral-site game neither can place is
   listed in the run's `venuesUnplaced`. It is shown only (a pin on the
   clubhouse ticket); it never decides a lock, a grade or a week.
3. Official lines lock at their configured time. Picks remain editable until
   kickoff, not merely until the line locks.
   If the provider is unavailable, the most recent preliminary line may lock
   only when it is no more than 30 hours old (so the 7 AM snapshot from the day
   before covers an 8 AM lock). An older or unverified line stays
   preliminary and opens an urgent Commissioner review instead of being guessed.
4. Final-score eligibility begins 175 minutes (two hours and fifty-five minutes) after kickoff. Automation polls
   only eligible unfinished games, imports verified finals, and grades ATS and
   Survivor atomically.
5. The major weekly recap becomes eligible Tuesday at 6:30 AM Eastern. It sends
   only after the week is trustworthy; a late result sends as soon as it settles
   rather than waiting another week.
6. The normal default-week handoff is Wednesday at 3:00 AM Eastern and at least
   24 hours after the prior week settled. If the next kickoff is less than 24
   hours away, the handoff may occur immediately when the prior week settles.
7. Default handoff never hides history. Every completed period remains
   available in the week selector.

Period completion is fail-closed for missing lines, pending grades, or other
unresolved competitive records. Verified cancelled and no-contest games settle
as void disruptions and do not hold the handoff. A postponed game no longer
holds it either (owner, 2026-11-29): its picks stay open while the week runs,
and whatever is still on it when the week hands off is voided by
`complete_scoring_period_atomically` (audit reason `postponed_at_handoff`).
