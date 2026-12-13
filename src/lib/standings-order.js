/**
 * The order of the Pick'em standings: most wins first; among players level on wins, whoever still has a pick open this week (not yet
 * graded) above whoever has none, the more open the higher (owner, 2026-12-13: they can still move); then by name. Only the order:
 * players level on wins still share their place.
 * @param {{ wins: number, openPicks?: number, firstName: string }} a
 * @param {{ wins: number, openPicks?: number, firstName: string }} b
 */
export function compareStandings(a, b) {
  return b.wins - a.wins || (b.openPicks ?? 0) - (a.openPicks ?? 0) || a.firstName.localeCompare(b.firstName);
}
