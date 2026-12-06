/**
 * Where a scrolled sheet should come to rest (owner, 2026-12-05: the Bowl sheet "will only ever do really one game at a time and feels
 * super sticky"). The browser's own snapping stopped a flick at the next bowl, so the sheet now scrolls freely and, once it is still,
 * eases to the nearest resting place: a whole bowl beside the held columns, a whole row under the header.
 * @param {number} at       where it is now (px)
 * @param {number[]} stops  where a bowl or row sits flush (px), any order
 * @param {number} max      the furthest it can scroll (px); the very end is always a resting place too
 * @returns {number}        the nearest resting place, inside 0..max
 */
export function nearestStop(at, stops, max) {
  const places = [...stops.filter((stop) => stop >= 0 && stop <= max), 0, max];
  return places.reduce((best, stop) => Math.abs(stop - at) < Math.abs(best - at) ? stop : best, places[0]);
}
