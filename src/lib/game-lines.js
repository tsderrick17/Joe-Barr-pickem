import { dateFormat } from "./date-format.js";
/**
 * How a game reads in the pool, wherever it is shown: its kickoff in Eastern time, each side's line as a pick of that side reads it,
 * and how far a side finished past its line. Shared by the clubhouse room, its ticket and the Big Board.
 */

export const ET = "America/New_York";

/**
 * "Sun 1:00 PM", Eastern.
 * @param {string | null | undefined} iso
 */
export function kickoffLabel(iso) {
  if (!iso) return "TBA";
  const date = new Date(iso);
  const day = dateFormat("en-US", { timeZone: ET, weekday: "short" }).format(date);
  const time = dateFormat("en-US", { timeZone: ET, hour: "numeric", minute: "2-digit" }).format(date);
  return `${day} ${time}`;
}

/**
 * A team's line as its pick reads it: "-3.5" for the favorite, "+3.5" for the other side, "PK" for none, "—" before there is a line.
 * @param {{ officialSpread?: number | string | null, preliminarySpread?: number | string | null, favoriteTeamId?: string | null }} game
 * @param {string} teamId
 */
export function lineFor(game, teamId) {
  const spread = game.officialSpread ?? game.preliminarySpread;
  if (spread === null || spread === undefined) return "—";
  const size = Math.abs(Number(spread));
  if (size === 0 || !game.favoriteTeamId) return "PK";
  return `${teamId === game.favoriteTeamId ? "-" : "+"}${size}`;
}

/**
 * The favourite's line for a game's heading on the playoff Big Board: shown under that team, or "PK" when the game is even; null before
 * a line is in. Lines are as lineFor gives them ("-2.5", "+2.5", "PK", "—"); the minus becomes a true minus sign.
 * @param {{ awayLine: string, homeLine: string }} game
 * @returns {{ side: "away" | "home" | "even", text: string } | null}
 */
export function favouriteLine(game) {
  if (game.awayLine?.startsWith("-")) return { side: "away", text: `−${game.awayLine.slice(1)}` };
  if (game.homeLine?.startsWith("-")) return { side: "home", text: `−${game.homeLine.slice(1)}` };
  if (game.awayLine === "PK" || game.homeLine === "PK") return { side: "even", text: "PK" };
  return null;
}

/** A line as a number: "-3.5" is -3.5, "+3" is 3, "PK" is 0, no line yet is null. */
const spreadOf = (/** @type {string} */ line) => (line === "PK" ? 0 : /^[+-]?\d/.test(line) ? Number(line) : null);

/**
 * How far a team finished past its spread: its margin of victory plus its line. Positive covered it, zero is a push (a loss), negative missed it.
 * @param {number | null} score @param {number | null} other @param {string} line
 */
export function coverMargin(score, other, line) {
  const spread = spreadOf(line);
  return score === null || other === null || spread === null ? null : score - other + spread;
}
