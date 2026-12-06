/**
 * The Workshop Lab's shelf: the try-outs, newest first. The first one opens when nothing else is asked for.
 * @typedef {"treasurer" | "elimination" | "practice" | "states" | "skins" | "survivor" | "race" | "feel"} LabTryOut
 */

/** @type {Array<{ id: LabTryOut, name: string }>} */
export const LAB_SHELF = [
  { id: "treasurer", name: "Treasurer" },
  { id: "elimination", name: "Elimination" },
  { id: "states", name: "Game states" },
  { id: "skins", name: "Pad skins" },
  { id: "survivor", name: "Survivor" },
  { id: "race", name: "Horse race" },
  { id: "feel", name: "Feel test" },
  // A working tool rather than a try-out, so it sits at the end and never opens by itself.
  { id: "practice", name: "Survivor practice" },
];

/**
 * Which try-out to open: the one in the address (?try=), else the one last opened on this device, else the newest.
 * Anything that is not on the shelf is ignored.
 * @param {string | null | undefined} asked
 * @param {string | null | undefined} saved
 * @returns {LabTryOut}
 */
export function labChoice(asked, saved) {
  const known = (/** @type {string | null | undefined} */ id) => LAB_SHELF.some((item) => item.id === id);
  if (known(asked)) return /** @type {LabTryOut} */ (asked);
  if (known(saved)) return /** @type {LabTryOut} */ (saved);
  return LAB_SHELF[0].id;
}
