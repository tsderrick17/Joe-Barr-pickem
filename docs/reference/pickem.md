# Pick'em selection and scoring

Read before changing Pick'em picks, the pick limit, lines, grading or standings.

- Regular-season periods normally require two ATS picks.
- Playoff rounds use their configured slate sizes: Wild Card 6, Divisional 4,
  Conference Championships 2, and Super Bowl 1.
- A player may submit a full round at once. Each individual pick remains
  editable until its own kickoff, so earlier games can lock while later games
  remain changeable.
- A Pick'em save never resubmits or validates an unchanged Survivor selection.
  A sealed Survivor pick therefore cannot block a later legal Pick'em save.
- Pick'em and Bowl Pool save routes reject malformed bodies, duplicate game
  selections, and oversized arrays before reading a slate or writing picks.
  Omitting `survivorSelection` leaves it unchanged; explicit `null` requests a
  clear. The database remains the final authority for game membership, kickoff,
  ownership, and atomic saves.
- The selected team must belong to the selected game. A kicked-off pick cannot
  be added, removed, or replaced.
- Picks use the saved official line. A cover is a win; an ATS push or tied
  pick'em game is a loss under the pool rule.
- A missing usable official line leaves the pick pending and blocks unsafe
  period completion.
- Standings count only explicitly graded ATS wins. Pending, loss, and void rows
  never become wins by inference.
- A final tie for the Pick'em lead creates co-champions; the system invents no
  tiebreaker.
