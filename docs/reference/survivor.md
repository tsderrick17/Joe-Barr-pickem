# Survivor selection and scoring

Read before changing Survivor picks, eliminations, or the champion rule.

- Every active player is enrolled when Survivor opens for the season.
- Survivor is regular-season only. An active player must make one straight-up
  selection per period and cannot reuse a team from a non-void prior pick.
- A selection can be changed or cleared until its game's kickoff.
- A straight-up win advances the player. A loss or tie eliminates the entry.
- Missing the required selection by the final eligible kickoff eliminates the
  active entry.
- A cancelled or no-contest selection (or one still on a postponed game when its week hands off) is void, not a loss, and
  never advances Survivor. Voided selections do not consume the team and can
  be replaced while a legal future game remains. If no legal replacement
  remains, the disruption does not eliminate the entry or hold week rollover.
- Survivor results never count toward season-long ATS wins or ATS percentage.
- Survivor always ends with a champion, decided only once the deciding week has
  settled: the last entry standing wins alone (as soon as its own pick that week
  wins, or the week completes); if everyone left is eliminated in the same week,
  they share the title; if several entries survive the whole regular season, they
  share the title. Every co-champion gets a trophy and is named together.
- Once a Survivor champion is crowned the competition is over: the no-pick rule never eliminates the champion (or anyone) in a later week, the weekly
  recap never reports the champion as eliminated, and the Survivor table shows the champion as WON, not IN or OUT.
- On the Standings a lost Survivor entry still reads IN until it is officially
  out: another entry must make a correct pick in the same week (`officiallyOutEntryIds`).
  If everyone left loses together nobody is out, because they share the title. The
  stored status is unchanged; only the Standings display waits.
- The Survivor, Pick'em and Bowl trophies beside a name belong to the latest season's champion or
  co-champions; a new champion takes it from the previous one. The hover text lists every title.
