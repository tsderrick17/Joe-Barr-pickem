/**
 * How old a saved spread may be and still lock as the official line when DraftKings has none at lock time. Snapshots are taken once a day by
 * the 7 AM ET spread refresh and lines lock at 8 AM, so a game off the board on both mornings has a newest snapshot of 25 hours: 30 hours
 * lets that last posted line lock (audit D2, owner 2026-12-11), with room for the retry waits after the lock (audit D1). The Commissioner can
 * still change it on Game day.
 */
export const MAX_FALLBACK_LINE_AGE_MS = 30 * 60 * 60 * 1000;

/**
 * @param {string} capturedAt
 * @param {string} checkedAt
 */
export function isFallbackLineFresh(capturedAt, checkedAt) {
  const age = Date.parse(checkedAt) - Date.parse(capturedAt);
  return Number.isFinite(age) && age >= 0 && age <= MAX_FALLBACK_LINE_AGE_MS;
}
