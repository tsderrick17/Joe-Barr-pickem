/**
 * Whether the recap says how many entries remain (owner, 2026-12-16): only once two thirds of the season's bowls are done, when the count
 * starts to mean something.
 * @param {number} done bowls final or called off
 * @param {number} total every bowl this season
 */
export function bowlRemainingShown(done, total) {
  return total > 0 && done * 3 >= total * 2;
}

/**
 * The quiet line under the results picture (owner, 2026-12-16: "below the results. And much more subtle").
 * @param {number} remaining
 */
export function bowlRemainingNote(remaining) {
  return `${remaining} ${remaining === 1 ? "entry remains" : "entries remain"}.`;
}

/** @param {{ eliminated?: string[]; remaining?: number; champions?: string[] }} summary */
export function bowlRecapCopy({ eliminated = [], remaining, champions = [] }) {
  const parts = [];
  if (eliminated.length) parts.push(`${eliminated.join(", ")} ${eliminated.length === 1 ? "was" : "were"} eliminated today.`);
  if (Number.isInteger(remaining)) parts.push(`${remaining} ${remaining === 1 ? "entry remains" : "entries remain"}.`);
  if (champions.length === 1) parts.push(`Congratulations, ${champions[0]} — Bowl Pool Champion!`);
  if (champions.length > 1) parts.push(`Congratulations to our Bowl Pool co-champions: ${champions.join(", ")}!`);
  return parts.join(" ");
}
