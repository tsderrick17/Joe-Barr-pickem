import { easternDateTimeToUtc, getLineLock, getWeekStartKey, getWeekWindow } from "./schedule-time.js";
import { overseasVenue } from "./international-venues.js";

export const NFLVERSE_SCHEDULE_URL =
  "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv";

const currentTeamAliases = new Map([
  ["OAK", "LV"], ["SD", "LAC"], ["STL", "LAR"], ["LA", "LAR"],
]);

/**
 * @param {string} text
 * @returns {string[][]}
 */
function parseCsv(text) {
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') quoted = false;
      else field += character;
    } else if (character === '"') quoted = true;
    else if (character === ",") { row.push(field); field = ""; }
    else if (character === "\n") {
      row.push(field.replace(/\r$/, ""));
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += character;
  }
  if (field || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  return rows;
}

/**
 * @param {string} csv
 */
export function parseNflverseGameDates(csv) {
  const rows = parseCsv(csv);
  const headers = rows.shift() ?? [];
  const gamedayColumn = headers.indexOf("gameday");
  if (gamedayColumn < 0) {
    throw new Error("The NFL schedule feed is missing its gameday column.");
  }

  /** @type {Set<string>} */
  const gameDates = new Set();
  for (const row of rows) {
    const gameday = row[gamedayColumn]?.trim() ?? "";
    if (!gameday) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(gameday) || Number.isNaN(Date.parse(`${gameday}T12:00:00Z`))) {
      throw new Error(`The NFL schedule feed contains an invalid gameday: ${gameday}.`);
    }
    gameDates.add(gameday);
  }
  return gameDates;
}

/**
 * @param {string} gameday
 * @param {string} gametime
 */
function kickoffFromEastern(gameday, gametime) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(gameday);
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(gametime);
  if (!dateMatch || !timeMatch) return null;
  return easternDateTimeToUtc(
    Number(dateMatch[1]), Number(dateMatch[2]), Number(dateMatch[3]),
    Number(timeMatch[1]), Number(timeMatch[2]),
  );
}

/** The fewest weeks and games a complete regular season can have (today's 18 and 272). */
export const MIN_REGULAR_SEASON_WEEKS = 18;
export const MIN_REGULAR_SEASON_GAMES = 272;
const MAX_REGULAR_SEASON_WEEKS = 22;

/**
 * The regular season's shape, read from the feed rather than assumed: how many
 * weeks, and how many games each team plays. A longer season (for example 18
 * games over 19 weeks) is accepted as long as every week has games and all 32
 * teams play the same number of games.
 * @param {{ week: number, awayAbbreviation: string, homeAbbreviation: string }[]} games
 */
export function regularSeasonShape(games) {
  const weeks = games.reduce((most, game) => Math.max(most, game.week), 0);
  /** @type {Map<string, number>} */
  const appearances = new Map();
  for (const game of games) {
    for (const team of [game.awayAbbreviation, game.homeAbbreviation]) appearances.set(team, (appearances.get(team) ?? 0) + 1);
  }
  const counts = [...new Set(appearances.values())];
  return { weeks, teams: appearances.size, gamesPerTeam: counts.length === 1 ? counts[0] : null };
}

/**
 * @param {string} csv
 * @param {number} seasonYear
 * @param {{ allowWeekGameweekDrift?: boolean }} [options]
 */
export function parseNflverseRegularSeason(csv, seasonYear, { allowWeekGameweekDrift = false } = {}) {
  const rows = parseCsv(csv);
  const headers = rows.shift() ?? [];
  const required = ["game_id", "season", "game_type", "week", "gameday", "gametime", "away_team", "home_team"];
  const column = new Map(headers.map((header, index) => [header, index]));
  const missing = required.filter((header) => !column.has(header));
  if (missing.length) throw new Error(`The full-schedule feed is missing columns: ${missing.join(", ")}.`);

  const value = (/** @type {string[]} */ row, /** @type {string} */ name) => row[/** @type {number} */ (column.get(name))]?.trim() ?? "";
  const games = rows.flatMap((row) => {
    if (Number(value(row, "season")) !== seasonYear || value(row, "game_type") !== "REG") return [];
    const kickoff = kickoffFromEastern(value(row, "gameday"), value(row, "gametime"));
    const week = Number(value(row, "week"));
    if (!kickoff || !Number.isInteger(week) || week < 1 || week > MAX_REGULAR_SEASON_WEEKS) {
      throw new Error(`The full-schedule feed has an invalid date, time, or week for ${value(row, "game_id") || "an unnamed game"}.`);
    }
    const lineLock = getLineLock(kickoff);
    return [{
      providerEventId: value(row, "game_id"),
      week,
      kickoffAt: kickoff.toISOString(),
      awayAbbreviation: currentTeamAliases.get(value(row, "away_team")) ?? value(row, "away_team"),
      homeAbbreviation: currentTeamAliases.get(value(row, "home_team")) ?? value(row, "home_team"),
      lineLockAt: lineLock.lineLockAt,
      isInternational: lineLock.isInternational,
      gameweekKey: getWeekStartKey(kickoff),
      // Where a game abroad is played, from the feed's stadium (an older feed without the column simply has none); a neutral-site
      // game is also looked up on ESPN by its ESPN id (see game-venues.ts), which places a stadium not on the list.
      venue: overseasVenue(value(row, "stadium")),
      neutral: value(row, "location") === "Neutral",
      espnId: value(row, "espn") || null,
    }];
  });

  // Fewer games than a full season means the feed is not published yet.
  if (games.length < MIN_REGULAR_SEASON_GAMES) {
    throw new Error(`The ${seasonYear} full-schedule feed has ${games.length} regular-season games; expected at least ${MIN_REGULAR_SEASON_GAMES}. Import stopped.`);
  }
  const shape = regularSeasonShape(games);
  if (shape.weeks < MIN_REGULAR_SEASON_WEEKS || shape.teams !== 32 || shape.gamesPerTeam === null || shape.gamesPerTeam < 17
    || games.length !== shape.gamesPerTeam * 16) {
    throw new Error(`The ${seasonYear} full-schedule feed does not describe a complete season (${shape.weeks} weeks, ${shape.teams} teams, ${games.length} games). Import stopped.`);
  }
  if (new Set(games.map((game) => game.providerEventId)).size !== games.length) {
    throw new Error("The full-schedule feed repeats a provider game identifier.");
  }
  for (let week = 1; week <= shape.weeks; week += 1) {
    const weekGames = games.filter((game) => game.week === week);
    const keys = new Set(weekGames.map((game) => game.gameweekKey));
    if (weekGames.length < 12 || weekGames.length > 16 || (!allowWeekGameweekDrift && keys.size !== 1)) {
      throw new Error(`Week ${week} is incomplete or spans multiple pool gameweeks. Import stopped.`);
    }
  }
  const appearances = new Map();
  for (const game of games) {
    const pair = `${game.week}:${[game.awayAbbreviation, game.homeAbbreviation].sort().join(":")}`;
    if (appearances.has(pair)) throw new Error(`Week ${game.week} repeats the ${game.awayAbbreviation}/${game.homeAbbreviation} matchup.`);
    appearances.set(pair, true);
  }
  return games.sort((first, second) => first.kickoffAt.localeCompare(second.kickoffAt));
}

/**
 * @param {{ week: number, gameweekKey: string }[]} games
 * @param {Map<number, { id: string }>} periodsByWeek
 */
export function fullSchedulePeriodAssignments(games, periodsByWeek) {
  return [...periodsByWeek.entries()].map(([week, period]) => {
    const game = games.find((candidate) => candidate.week === week);
    if (!game) throw new Error(`Week ${week} has no game to establish its pool window.`);
    const window = getWeekWindow(game.gameweekKey);
    return { scoring_period_id: period.id, starts_at: window.startsAt, ends_at: window.endsAt };
  });
}
