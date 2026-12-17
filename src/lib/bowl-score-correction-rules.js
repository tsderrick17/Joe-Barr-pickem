// Bowl Pool score corrections (competition parity audit, 2026-12-17): the rules shared by the worker's check, the alert and the Commissioner's card.
// gradeBowlPick mirrors grade_bowl_pool_final_picks (supabase/migrations/20260929010000_atomic_grading_and_line_lock.sql) exactly; the database
// regrades on Apply, this only says beforehand whose result would change.

/** Finals this many days back are compared with ESPN's on every Bowl worker run. */
export const BOWL_CORRECTION_WINDOW_DAYS = 3;

/**
 * A Bowl pick's grade, as the database grades it: a pick'em line (0) goes to the straight-up winner, otherwise the margin with the spread must be
 * above zero; anything else, a tie included, is a loss. "pending" when the line or a score is missing.
 * @param {{ selectedTeamId: string, favoriteTeamId: string | null, lockedSpread: number | null, awayTeamId: string, homeTeamId: string, awayScore: number | null, homeScore: number | null }} pick
 * @returns {"win" | "loss" | "pending"}
 */
export function gradeBowlPick({ selectedTeamId, favoriteTeamId, lockedSpread, awayTeamId, homeTeamId, awayScore, homeScore }) {
  if (typeof awayScore !== "number" || typeof homeScore !== "number" || !Number.isInteger(awayScore) || !Number.isInteger(homeScore)) return "pending";
  if (typeof lockedSpread !== "number" || !Number.isFinite(lockedSpread)) return "pending";
  if (selectedTeamId !== awayTeamId && selectedTeamId !== homeTeamId) return "pending";
  const margin = selectedTeamId === awayTeamId ? awayScore - homeScore : homeScore - awayScore;
  if (lockedSpread === 0) return margin > 0 ? "win" : "loss";
  if (!favoriteTeamId) return "pending";
  return margin + (selectedTeamId === favoriteTeamId ? -lockedSpread : lockedSpread) > 0 ? "win" : "loss";
}

/**
 * Whose graded Bowl pick a new final would change.
 * @param {{ awayTeamId: string, homeTeamId: string, favoriteTeamId: string | null, lockedSpread: number | null, awayScore: number, homeScore: number, picks: Array<{ player: string, selectedTeamId: string, result: string | null }> }} game
 */
export function bowlCorrectionChanges({ awayTeamId, homeTeamId, favoriteTeamId, lockedSpread, awayScore, homeScore, picks }) {
  /** @type {Array<{ player: string, pool: string, from: string, to: string }>} */
  const changes = [];
  for (const pick of picks) {
    if (pick.result !== "win" && pick.result !== "loss") continue;
    const next = gradeBowlPick({ selectedTeamId: pick.selectedTeamId, favoriteTeamId, lockedSpread, awayTeamId, homeTeamId, awayScore, homeScore });
    if (next !== "pending" && next !== pick.result) changes.push({ player: pick.player, pool: "Bowl Pool", from: pick.result, to: next });
  }
  return changes.sort((left, right) => left.player.localeCompare(right.player));
}

/**
 * The alert for Bowl corrections ESPN has confirmed.
 * @param {Array<{ matchup: string, week: string, saved: string, espn: string, changes: Array<{ player: string, pool: string, from: string, to: string }> }>} corrections
 * @param {(changes: Array<{ player: string, pool: string, from: string, to: string }>) => string} changesLine
 */
export function composeBowlCorrectionAlert(corrections, changesLine) {
  const verdict = corrections.length === 1 ? `ESPN changed the final of the ${corrections[0].week}` : `ESPN changed ${corrections.length} bowl final scores`;
  const lines = [
    ...corrections.flatMap((item) => [`${item.week} (${item.matchup}): saved ${item.saved}, ESPN now ${item.espn}.`, changesLine(item.changes)]),
    "Nothing changes until you choose: Apply or Keep as is, on the Bowl Pool page.",
  ];
  const pushBody = `${corrections.map((item) => `${item.week} ${item.saved} → ${item.espn}`).join(" · ")}. Apply or keep it on the Bowl Pool page.`;
  return { verdict, lines, pushBody };
}
