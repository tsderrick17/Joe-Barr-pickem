/** When the clubhouse opens itself to every player: August 1, 2027 at 3 AM Eastern (EDT), as the Bowl Pool opens on its day (audit O2). */
export const CLUBHOUSE_OPENS_AT = "2027-08-01T07:00:00.000Z";

/**
 * Whether the clubhouse is open to every player under the Commissioner's override, at a moment: the override when one is set (true open,
 * false closed), else (null) whether its day has come.
 * @param {boolean | null} setting
 * @param {Date} [at]
 */
export function clubhouseOpenUnder(setting, at = new Date()) {
  return setting ?? at.getTime() >= Date.parse(CLUBHOUSE_OPENS_AT);
}
