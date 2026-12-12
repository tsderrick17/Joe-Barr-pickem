/**
 * The day the Bowl Pool opens (owner, 2026-12-11, for the 24-team playoff from 2027): the Monday after Selection Sunday, when every playoff
 * matchup is known. Selection Sunday follows the conference championships on the first Saturday of December, so the pool opens on that
 * Saturday's date + 2: December 7 in 2026 (as before), December 6 in 2027, December 4 in 2028. The day is a December date in Eastern time.
 * @param {number} seasonYear
 * @returns {number} the day of December
 */
export function bowlOpeningDay(seasonYear) {
  // December 1's weekday (0 Sunday … 6 Saturday); the calendar date alone, so no time zone can move it.
  const weekday = new Date(Date.UTC(seasonYear, 11, 1)).getUTCDay();
  const firstSaturday = 1 + ((6 - weekday + 7) % 7);
  return firstSaturday + 2;
}
