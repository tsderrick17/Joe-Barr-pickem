# Playoffs: eligibility and forfeiting

Read before changing playoff rounds, day-start eligibility, the race note, or forfeits.

## Playoff eligibility

The same day-start rule runs in the late regular season (from week 12; nobody can be out sooner): a player who cannot tie the leader at the
start of a day makes no more Pick'em picks and picks from that day on are voided. There is no snapshot then; the math runs live. Survivor is
unaffected, and forfeiting stays a playoff choice.

Playoff competition uses cumulative season ATS wins and the remaining possible
playoff wins.

- At the beginning of each Eastern game day that actually contains a playoff
  game, the database creates one immutable eligibility snapshot for every
  active player. It waits for all earlier game days to finish reconciling first.
- On a day with no playoff game (and while an earlier day is still being
  graded) there is no snapshot. The site runs the same math live without saving
  or voiding anything, so a player who can no longer catch the leader is out as
  soon as the playoffs open for picks; the next game day's snapshot records it.
  A pick still waiting for its grade counts for its own player only.
- Wins from games on that same day do not change who may compete later that
  day. If a player could tie the leader at day start, every eligible game that
  day still counts for that player.
- A player is out only when `day-start wins + remaining possible wins` is less
  than the day-start leader's wins. Tying remains mathematically alive.
- Future playoff periods contribute no more wins than their real remaining
  schedule and configured pick limit allow.
- When a new day-start snapshot marks a player ineligible, their affected
  future pending picks are atomically changed to `void`. They are excluded from
  totals rather than left as losses.
- The playoff race note: the morning after every playoff game day (6:00 AM
  Eastern, pg_cron `post-playoff-race-chat-note` every fifteen minutes until
  9:45 AM), the Commissioner's moderator note in the pool chat reads, line by
  line: "4 games left.", "Gary leads." (with "Magic number: 3" after it when
  the leader's magic number is 5 or less: the wins the leader still needs to
  win the pool outright even if everyone else gets every remaining game right,
  the closest chaser's wins plus games left minus the leader's wins plus one;
  co-leaders get "tied for the lead" and no number), then everyone still alive grouped by how far back ("2 back:
  Connor", "3 back: Rick and Tyler"), then
  "Knocked out yesterday: ..." (alive before the day, out after it, by the same
  math as the snapshot, so it names exactly who the next snapshot scratches)
  and "Forfeited yesterday: ...". It never names picks and never shows a score;
  a forfeited player is in no other line. It waits until every game
  through that day is final and graded, posts once per round and day
  (`pool_chat_messages.announcement_key`, `post_playoff_race_notes`), and
  posts nothing after the Super Bowl, where the champion's congratulations
  takes over. Moderator notes may run to
  1,000 characters; players' messages keep the 280 limit.

### Forfeiting

- A player who is still in the race may forfeit the Pick'em from the bottom of
  the Slate, as soon as the first playoff round is open for picks. It takes
  three separate clicks on three different questions ("Forfeit?", "Don't give
  up, you still have a chance! Still want to forfeit?", "I understand this
  can't be undone and my Pick'em season would end."); only the third sends
  anything, and a "Never mind" link backs out at any point. In the clubhouse
  ticket (owner, 2026-12-09) the last two steps are one: after "Forfeit?" the
  warning shows with a "Slide to forfeit" bar whose thumb must be dragged the
  whole way across; let go early and it springs back, so a tap never forfeits.
- `forfeit_pickem_season` records one forfeit per player and season
  (`pickem_forfeits`) and, in the same transaction, voids the player's pending
  picks on playoff games that have not started (excluded from totals, never
  graded as losses, the same treatment as a player who can no longer catch the
  leader). Picks on games that already kicked off stay on the card and grade
  when those games finalize, so the score is final once the last of them has
  graded. It is idempotent and audited (`pickem_forfeited`, and
  `ats_pick_voided` with reason `forfeited`).
- From then on `replace_unlocked_picks` refuses the player's saves in the
  database itself, and `/api/picks` answers 403. The Slate and Standings show
  no ticket and no banner (as for an eliminated player): the Standings row
  carries a FORFEITED stamp over the final score, which says it.
- Only the Commissioner can reverse a forfeit (Players page: a "Forfeited the
  Pick'em playoffs" tag with a two-step Reinstate). A reversal lets the player
  pick again for games that have not started; picks voided by the forfeit are
  not restored. It is audited (`pickem_forfeit_reversed`).
