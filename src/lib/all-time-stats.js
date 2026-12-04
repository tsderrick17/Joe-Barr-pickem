/**
 * The Trophy Room's numbers: every season's champions, and an all-time table with baseball-style averages.
 *
 * Only graded Pick'em picks count (a win or a loss; a push is a loss, and voided or pending picks never count). Like a batter:
 *   AB   at bats: graded picks            H    hits: covers
 *   AVG  H / AB                           SLG  total bases / AB, where covering as the favorite is a single and covering as an underdog is a double
 *   Best season AVG, over seasons with at least BEST_SEASON_MIN_AB picks
 *   Streak: the longest run of consecutive covers, in the order the games kicked off
 * A player is "qualified" for the batting title at QUALIFYING_AB or more picks, like a batter's plate appearances.
 * The Bowl Pool is a separate game and is not part of the batting table; its champions appear only in the season plaques.
 * Survivor exit: the average regular-season week a player was knocked out of Survivor, over the seasons they were eliminated
 * (a season still alive or won is not an exit, so it is not averaged in).
 * Half-point games: graded picks that finished exactly half a point from the number (won or lost by a half), as halfWins and halfLosses.
 * Pushes picked: picks that landed exactly on the number (graded as losses under the pool rule). Both need the final score and the locked spread.
 * The Other Stats view is regular season only: half-point games and pushes picked count regular-season picks, never a playoff round (the Record
 * view's wins and hit rate count every graded pick).
 */
export const QUALIFYING_AB = 50;
export const BEST_SEASON_MIN_AB = 20;

/**
 * @typedef {{ id: string, player_id: string, game_id: string, scoring_period_id: string, selected_team_id: string, result: string }} TrophyPick
 * @typedef {{ playerId: string, name: string }} Champion
 * @typedef {{ seasonYear: number, pickem: Champion[] | null, survivor: Champion[] | null, bowl: Champion[] | null }} TrophyRow
 * @typedef {{ pickem: number, survivor: number }} Titles
 */

const isGraded = (/** @type {{ result: string }} */ pick) => pick.result === "win" || pick.result === "loss";

/**
 * ".571" like a batting average; a perfect 1.000 keeps its zero.
 * @param {number | null | undefined} value
 */
export function formatAverage(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const text = value.toFixed(3);
  return text.startsWith("0") ? text.slice(1) : text;
}

/**
 * @param {{
 *   players: { id: string, first_name: string }[],
 *   seasons: { id: string, year: number }[],
 *   periods: { id: string, season_id: string, display_order: number, period_type: string }[],
 *   survivorEntries: { player_id: string, eliminated_scoring_period_id: string | null }[],
 *   games: { id: string, kickoff_at: string, home_team_id?: string, away_team_id?: string, home_score?: number | null, away_score?: number | null }[],
 *   lines: { game_id: string, favorite_team_id: string | null, locked_spread?: number | null }[],
 *   picks: { id: string, player_id: string, game_id: string, scoring_period_id: string, selected_team_id: string, result: string }[],
 *   championships: { season_year: number, pool: string, player_id: string }[],
 *   bowlChampionships: { season_year: number, player_id: string }[],
 * }} input
 */
export function buildAllTimeStats({ players, seasons, periods, games, lines, picks, survivorEntries = [], championships = [], bowlChampionships = [] }) {
  const nameById = new Map(players.map((player) => [player.id, player.first_name]));
  const seasonYearByPeriod = new Map(periods.map((period) => [period.id, seasons.find((season) => season.id === period.season_id)?.year ?? null]));
  const regularPeriodIds = new Set(periods.filter((period) => period.period_type === "regular").map((period) => period.id));
  const kickoffByGame = new Map(games.map((game) => [game.id, Date.parse(game.kickoff_at)]));
  const favoriteByGame = new Map(lines.map((line) => [line.game_id, line.favorite_team_id]));
  const spreadByGame = new Map(lines.map((line) => [line.game_id, line.locked_spread]));
  const gameById = new Map(games.map((game) => [game.id, game]));
  /** How far a pick finished from the number, in points: positive covered, negative missed, 0 a push; null when the score or spread is missing. */
  const marginAgainstNumber = (/** @type {TrophyPick} */ pick) => {
    const game = gameById.get(pick.game_id), spread = spreadByGame.get(pick.game_id);
    if (!game || typeof spread !== "number" || !Number.isFinite(game.home_score) || !Number.isFinite(game.away_score)) return null;
    const home = /** @type {number} */ (game.home_score), away = /** @type {number} */ (game.away_score);   // finite, checked above
    const margin = pick.selected_team_id === game.home_team_id ? home - away : away - home;
    return margin + (pick.selected_team_id === favoriteByGame.get(pick.game_id) ? -spread : spread);
  };

  /** @type {Map<string, Titles>} */
  const titlesByPlayer = new Map();
  const addTitle = (/** @type {string} */ playerId, /** @type {"pickem" | "survivor"} */ pool) => {
    const titles = titlesByPlayer.get(playerId) ?? { pickem: 0, survivor: 0 };
    titles[pool] += 1;
    titlesByPlayer.set(playerId, titles);
  };

  // Trophy room: one row per season, newest first, with each pool's champion (or null when none was crowned).
  /** @type {Map<number, TrophyRow>} */
  const trophyBySeason = new Map();
  const trophyRow = (/** @type {number} */ year) => {
    /** @type {TrophyRow} */
    const row = trophyBySeason.get(year) ?? { seasonYear: year, pickem: null, survivor: null, bowl: null };
    trophyBySeason.set(year, row);
    return row;
  };
  const champion = (/** @type {string} */ playerId) => ({ playerId, name: nameById.get(playerId) ?? "Former player" });
  // A Bowl Pool crown can come from the shared ledger (pool_championships, where last year's winner is recorded) or from the Bowl Pool's own
  // table; a player is listed once for a year however many places record it.
  const addBowl = (/** @type {number} */ year, /** @type {string} */ playerId) => {
    const row = trophyRow(year);
    if (row.bowl?.some((existing) => existing.playerId === playerId)) return;
    row.bowl = [...(row.bowl ?? []), champion(playerId)];
  };
  for (const record of championships) {
    if (record.pool === "bowl") { addBowl(record.season_year, record.player_id); continue; }
    if (record.pool !== "pickem" && record.pool !== "survivor") continue;
    // A tied Pick'em season has co-champions: keep every name.
    const row = trophyRow(record.season_year);
    row[record.pool] = [...(row[record.pool] ?? []), champion(record.player_id)];
    addTitle(record.player_id, record.pool);
  }
  for (const record of bowlChampionships) addBowl(record.season_year, record.player_id);
  const trophies = [...trophyBySeason.values()].sort((a, b) => b.seasonYear - a.seasonYear);

  // Survivor exits: the regular-season week number of each elimination.
  const weekByPeriod = new Map(periods.filter((period) => period.period_type === "regular").map((period) => [period.id, period.display_order]));
  /** @type {Map<string, number[]>} */
  const exitWeeksByPlayer = new Map();
  for (const entry of survivorEntries) {
    const week = entry.eliminated_scoring_period_id ? weekByPeriod.get(entry.eliminated_scoring_period_id) : undefined;
    if (week === undefined) continue;
    exitWeeksByPlayer.set(entry.player_id, [...(exitWeeksByPlayer.get(entry.player_id) ?? []), week]);
  }
  const survivorExit = (/** @type {string} */ playerId) => {
    const weeks = exitWeeksByPlayer.get(playerId) ?? [];
    return weeks.length ? { averageWeek: weeks.reduce((sum, week) => sum + week, 0) / weeks.length, exits: weeks.length } : null;
  };

  // All-time table.
  /** @type {Map<string, TrophyPick[]>} */
  const picksByPlayer = new Map();
  for (const pick of picks) {
    if (!isGraded(pick)) continue;
    const list = picksByPlayer.get(pick.player_id) ?? [];
    list.push(pick);
    picksByPlayer.set(pick.player_id, list);
  }

  /** @type {Array<{ playerId: string, name: string, seasons: number, ab: number, h: number, avg: number | null, slg: number | null, bestSeason: { year: number, avg: number, ab: number } | null, longestStreak: number, halfWins: number, halfLosses: number, pushes: number, survivorExit: ReturnType<typeof survivorExit>, titles: Titles, qualified: boolean }>} */
  const rows = [];
  for (const [playerId, playerPicks] of picksByPlayer) {
    playerPicks.sort((a, b) => (kickoffByGame.get(a.game_id) ?? 0) - (kickoffByGame.get(b.game_id) ?? 0) || a.id.localeCompare(b.id));
    let hits = 0;
    let bases = 0;
    let streak = 0;
    let longest = 0;
    let halfWins = 0;
    let halfLosses = 0;
    let pushes = 0;
    /** @type {Map<number | null, { ab: number, h: number }>} */
    const bySeason = new Map();
    for (const pick of playerPicks) {
      const against = regularPeriodIds.has(pick.scoring_period_id) ? marginAgainstNumber(pick) : null;   // Other Stats: regular season only
      if (against !== null) {
        if (Math.abs(against) === 0.5) { if (against > 0) halfWins += 1; else halfLosses += 1; }
        if (against === 0) pushes += 1;
      }
      const year = seasonYearByPeriod.get(pick.scoring_period_id) ?? null;
      const season = bySeason.get(year) ?? { ab: 0, h: 0 };
      bySeason.set(year, season);
      season.ab += 1;
      if (pick.result === "win") {
        hits += 1;
        season.h += 1;
        const favorite = favoriteByGame.get(pick.game_id);
        bases += favorite && favorite !== pick.selected_team_id ? 2 : 1;
        streak += 1;
        longest = Math.max(longest, streak);
      } else {
        streak = 0;
      }
    }
    const ab = playerPicks.length;
    /** @type {{ year: number, avg: number, ab: number } | null} */
    let best = null;
    for (const [year, season] of bySeason) {
      if (year === null || season.ab < BEST_SEASON_MIN_AB) continue;
      const average = season.h / season.ab;
      if (!best || average > best.avg) best = { year, avg: average, ab: season.ab };
    }
    const titles = titlesByPlayer.get(playerId) ?? { pickem: 0, survivor: 0 };
    rows.push({
      playerId,
      name: nameById.get(playerId) ?? "Former player",
      seasons: [...bySeason.keys()].filter((year) => year !== null).length,
      ab,
      h: hits,
      avg: hits / ab,
      slg: bases / ab,
      bestSeason: best,
      longestStreak: longest,
      halfWins,
      halfLosses,
      pushes,
      survivorExit: survivorExit(playerId),
      titles,
      qualified: ab >= QUALIFYING_AB,
    });
  }

  // A champion or a Survivor veteran from a season with no pick history on file (the inaugural year) still belongs in the table, with no at bats.
  for (const playerId of new Set([...titlesByPlayer.keys(), ...exitWeeksByPlayer.keys()])) {
    if (picksByPlayer.has(playerId)) continue;
    rows.push({ playerId, name: nameById.get(playerId) ?? "Former player", seasons: 0, ab: 0, h: 0, avg: null, slg: null, bestSeason: null, longestStreak: 0, halfWins: 0, halfLosses: 0, pushes: 0, survivorExit: survivorExit(playerId), titles: titlesByPlayer.get(playerId) ?? { pickem: 0, survivor: 0 }, qualified: false });
  }

  rows.sort((a, b) => {
    if (a.qualified !== b.qualified) return a.qualified ? -1 : 1;
    if (a.qualified) return (b.avg ?? 0) - (a.avg ?? 0) || b.h - a.h || a.name.localeCompare(b.name);
    return b.ab - a.ab || (b.avg ?? 0) - (a.avg ?? 0) || a.name.localeCompare(b.name);
  });
  return { trophies, players: rows };
}
