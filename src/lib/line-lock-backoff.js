/**
 * A game still without a line after its lock time is asked for again on a growing wait (audit D1, 2026-12-06): every paid ask costs an
 * Odds credit, and a game DraftKings takes off the board on game morning used to cost one a minute until kickoff (up to ~740 credits).
 * After the 1st miss wait 1 minute, then 5, then 15, then 30 between asks, and stop after LINE_ASKS_PER_GAME paid asks; the watchdog's
 * "Official lines missed their lock" alert and the Commissioner's Game day line cover the rest.
 */
export const LINE_RETRY_MINUTES = [1, 5, 15, 30];
export const LINE_ASKS_PER_GAME = 16;

/**
 * Whether a game due a line may be asked for now.
 * @param {number} misses paid asks since its lock time that came back without a line
 * @param {string | null} lastMissAt when the latest of them ran
 * @param {Date} now
 */
export function lineAskIsDue(misses, lastMissAt, now) {
  if (misses <= 0 || !lastMissAt) return true;
  if (misses >= LINE_ASKS_PER_GAME) return false;
  const wait = LINE_RETRY_MINUTES[Math.min(misses, LINE_RETRY_MINUTES.length) - 1];
  return now.getTime() >= Date.parse(lastMissAt) + wait * 60_000 - 5_000;   // a run that starts a few seconds early still counts
}

/**
 * Each due game's misses so far, from the line-lock runs since the earliest lock time.
 * @param {Array<{ completed_at: string | null, details: unknown }>} runs
 * @param {Array<{ id: string, line_lock_at: string }>} games
 * @returns {Map<string, { misses: number, lastMissAt: string | null }>}
 */
export function lineMisses(runs, games) {
  /** @type {Map<string, { misses: number, lastMissAt: string | null }>} */
  const byGame = new Map(games.map((game) => [game.id, { misses: 0, lastMissAt: null }]));
  const lockAt = new Map(games.map((game) => [game.id, Date.parse(game.line_lock_at)]));
  for (const run of runs) {
    const details = run.details && typeof run.details === "object" ? /** @type {Record<string, unknown>} */ (run.details) : {};
    const ids = Array.isArray(details.missingGameIds) ? details.missingGameIds : [];
    const at = run.completed_at ?? (typeof details.checkedAt === "string" ? details.checkedAt : null);
    if (!at || details.providerRequested !== true) continue;
    for (const id of ids) {
      const seen = typeof id === "string" ? byGame.get(id) : undefined;
      if (!seen || Date.parse(at) < (lockAt.get(id) ?? Infinity)) continue;
      seen.misses += 1;
      if (!seen.lastMissAt || Date.parse(at) > Date.parse(seen.lastMissAt)) seen.lastMissAt = at;
    }
  }
  return byGame;
}
