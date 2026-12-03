/**
 * The pool's constitution, as the clubhouse's rule book shows it. It moved here from the Commissioner's Handbook when the Handbook was
 * retired (owner, 2026-11-29: the constitution is published in the clubhouse now).
 */
// The pool's constitution, written to the player: what they pick, how it is scored and how each contest is won.
// Every clause states something the site does today; change the rule in the code and its clause here together.
export const POOL_CONSTITUTION: Array<{ part: string; articles: Array<{ title: string; clauses: string[] }> }> = [
  {
    part: "1 · PICK’EM",
    articles: [
      { title: "Article I · Your picks", clauses: [
        "Pick 2 games against the spread every regular-season week, and every playoff game against the spread.",
        "Picks are revealed at kickoff.",
      ] },
      { title: "Article II · The lines", clauses: [
        "Lines lock at 8:00 AM Eastern on game day. Early-morning kickoffs lock at 6:00 PM Eastern the night before. That line will not change.",
      ] },
      { title: "Article III · Winning", clauses: [
        "Only wins count. Pushes and ties are losses.",
        "Pick until you are mathematically eliminated. Players tied for the most wins after the Super Bowl are co-champions.",
      ] },
    ],
  },
  {
    part: "2 · SURVIVOR",
    articles: [
      { title: "Article IV · Survivor", clauses: [
        "Everyone plays.",
        "Pick 1 team to win straight up every week. You may use each team once.",
        "Co-champions are crowned if every player still alive picks a loser the same week, or if more than one player is still alive after the regular season.",
      ] },
    ],
  },
  {
    part: "3 · THE BOWL POOL",
    articles: [
      { title: "Article V · The Bowl Pool", clauses: [
        "Optional. Enter before the first bowl kicks off.",
        "Pick every bowl game, including the College Football Playoff, against the spread. Most wins at the end is the winner. Missed picks count as losses.",
        "The tiebreaker is the closest guess to the total combined points in the National Championship game.",
        "Lines lock at 8:00 AM Eastern on game day. Picks are hidden until kickoff. Whole-number spreads get a half point added so no game can push.",
      ] },
    ],
  },
];
