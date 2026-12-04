// The Bowl Pool's second score source (owner, 2026-12-03): CollegeFootballData.com. ESPN stays the source of truth for when a game is final; a final
// is saved only when CollegeFootballData has the same game final with the same score for each side. Pure functions; the fetching and the saving
// are in `bowl-score-backup.ts` and `sync-bowl-pool.ts`.

/** @typedef {{ id?: number | string, startDate?: string, start_date?: string, completed?: boolean, homeTeam?: string, home_team?: string, awayTeam?: string, away_team?: string, homePoints?: number | null, home_points?: number | null, awayPoints?: number | null, away_points?: number | null }} CfbdGame */

/** A school's name reduced to letters and digits, accents dropped: "Hawai'i" and "Hawaii", "San José State" and "San Jose State" match. @param {unknown} value */
export function schoolKey(value) {
  return String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** CollegeFootballData's game in one shape, whichever spelling its fields come in. @param {CfbdGame} game */
export function cfbdGame(game) {
  const points = (/** @type {unknown} */ value) => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null);
  return {
    id: game.id === undefined || game.id === null ? null : String(game.id),
    start: game.startDate ?? game.start_date ?? null,
    completed: game.completed === true,
    home: { name: game.homeTeam ?? game.home_team ?? "", points: points(game.homePoints ?? game.home_points) },
    away: { name: game.awayTeam ?? game.away_team ?? "", points: points(game.awayPoints ?? game.away_points) },
  };
}

/** Every name ESPN gives a team, as keys. @param {{ location?: string, shortDisplayName?: string, displayName?: string } | undefined} team */
function espnKeys(team) {
  return new Set([team?.location, team?.shortDisplayName, team?.displayName].filter(Boolean).map(schoolKey));
}

/**
 * ESPN's game and its score for each side, as the worker reads them.
 * @param {import("./bowl-pool-espn-schedule.js").EspnEvent} event
 */
function espnSides(event) {
  const competitors = event.competitions?.[0]?.competitors ?? [];
  const side = (/** @type {string} */ homeAway, /** @type {number} */ fallback) => competitors.find((/** @type {{ homeAway?: string }} */ competitor) => competitor.homeAway === homeAway) ?? competitors[fallback];
  const score = (/** @type {{ score?: unknown } | undefined} */ competitor) => (typeof competitor?.score === "string" && /^\d+$/.test(competitor.score) ? Number(competitor.score) : typeof competitor?.score === "number" ? competitor.score : null);
  const away = side("away", 0); const home = side("home", 1);
  return { away: { keys: espnKeys(away?.team), points: score(away) }, home: { keys: espnKeys(home?.team), points: score(home) } };
}

/**
 * CollegeFootballData's copy of an ESPN game: the same game id (CollegeFootballData keeps ESPN's ids), or else both schools on the same day.
 * @param {import("./bowl-pool-espn-schedule.js").EspnEvent} event
 * @param {CfbdGame[]} games
 */
export function backupGameFor(event, games) {
  const all = games.map(cfbdGame);
  const byId = all.find((game) => game.id === String(event.id));
  if (byId) return byId;
  const sides = espnSides(event);
  const when = Date.parse(event.date ?? "");
  return all.find((game) => {
    const start = Date.parse(game.start ?? "");
    if (!Number.isFinite(when) || !Number.isFinite(start) || Math.abs(start - when) > 36 * 60 * 60 * 1000) return false;
    const names = [schoolKey(game.home.name), schoolKey(game.away.name)];
    return names.some((name) => sides.away.keys.has(name)) && names.some((name) => sides.home.keys.has(name));
  }) ?? null;
}

/**
 * What the backup says about a game ESPN calls final.
 * - "off": no backup is set up; ESPN's final stands alone, as before.
 * - "agree": the backup has it final with the same score for each side.
 * - "disagree": the backup has it final with another score (`backup` holds it, as away and home).
 * - "pending": the backup is unreachable, does not have the game, or does not have it final yet.
 * @param {import("./bowl-pool-espn-schedule.js").EspnEvent} event
 * @param {CfbdGame[] | null | "unavailable"} games null when no backup is set up
 * @returns {{ state: "off" | "agree" | "disagree" | "pending", backup?: { away: number, home: number } }}
 */
export function backupVerdict(event, games) {
  if (games === null) return { state: "off" };
  if (games === "unavailable") return { state: "pending" };
  const game = backupGameFor(event, games);
  if (!game || !game.completed || game.home.points === null || game.away.points === null) return { state: "pending" };
  const sides = espnSides(event);
  // A neutral-site bowl can list the schools the other way round: each side is matched by its school when the names allow.
  const swapped = sides.away.keys.has(schoolKey(game.home.name)) && sides.home.keys.has(schoolKey(game.away.name));
  const backup = swapped ? { away: game.home.points, home: game.away.points } : { away: game.away.points, home: game.home.points };
  return backup.away === sides.away.points && backup.home === sides.home.points ? { state: "agree", backup } : { state: "disagree", backup };
}
