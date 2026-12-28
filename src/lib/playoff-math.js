import { dateFormat } from "./date-format.js";

/** @param {string | Date} value */
function easternDay(value) {
  const parts = dateFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return `${values.get("year")}-${values.get("month")}-${values.get("day")}`;
}

/** @typedef {{ id: string }} Player */
/** @typedef {{ id: string, display_order: number, period_type: string, status: string, max_picks: number }} ScoringPeriod */
/** @typedef {{ id: string, scoring_period_id: string, kickoff_at: string, status: string }} Game */
/** @typedef {{ player_id: string, game_id: string, result: string }} Pick */
/** @typedef {{ applies: boolean, leaderWinsAtDayStart: number, remainingPossibleWins: number, eliminatedPlayerIds: Set<string> }} PlayoffEligibility */
/** @typedef {{ players: Player[], periods: ScoringPeriod[], games: Game[], picks: Pick[], targetPeriodId: string, now?: Date, extraPicks?: Map<string, number> }} EligibilityInput */

/** The earliest week in which anyone can be out: before it, too many picks are still to come for any gap to be out of reach. */
export const FIRST_ELIMINATION_WEEK = 12;

/**
 * A quick look before reading a season's picks: in the regular season nobody can be out while the widest gap in wins is no bigger than what
 * the weeks after this one can still give.
 * @param {{ display_order: number, max_picks: number }[]} periods
 * @param {number} currentOrder
 * @param {number[]} wins  each active player's season wins
 */
export const gapIsWideEnough = (periods, currentOrder, wins) => wins.length > 0
  && Math.max(...wins) - Math.min(...wins) > periods.filter((period) => period.display_order > currentOrder).reduce((total, period) => total + period.max_picks, 0);

/** @param {{ period_type: string, status: string, display_order: number }} period */
export const eliminationApplies = (period) => period.status === "active" && (period.period_type === "playoff" || period.display_order >= FIRST_ELIMINATION_WEEK);

/**
 * Playoff eligibility is deliberately measured from the start of the current
 * Eastern game day. That prevents a player from being locked out midway
 * through a slate that was still capable of tying the lead that morning.
 *
 * @param {EligibilityInput} input
 * @returns {PlayoffEligibility}
 */
export function calculatePlayoffEligibility({ players, periods, games, picks, targetPeriodId, now = new Date(), extraPicks = new Map() }) {
  const target = periods.find((period) => period.id === targetPeriodId);
  const applies = Boolean(target && eliminationApplies(target));
  if (!applies || !target) return { applies: false, eliminatedPlayerIds: new Set(), leaderWinsAtDayStart: 0, remainingPossibleWins: 0 };

  const day = easternDay(now);
  const gameById = new Map(games.map((game) => [game.id, game]));
  // In the regular season every week still to come counts too (owner, 2026-12-28: out before the playoffs, the same day-start rule).
  const playoffPeriods = periods.filter((period) => period.display_order >= target.display_order && (period.period_type === "playoff" || target.period_type === "regular"));
  const winsAtDayStart = new Map(players.map((player) => [player.id, 0]));

  // An earlier day's pick still waiting for its grade may yet be a win: it keeps its own player alive, but never
  // raises the leader.
  const ungraded = new Map();
  for (const pick of picks) {
    const game = gameById.get(pick.game_id);
    if (!game || easternDay(game.kickoff_at) >= day) continue;
    const tally = pick.result === "win" ? winsAtDayStart : pick.result === "pending" ? ungraded : null;
    tally?.set(pick.player_id, (tally.get(pick.player_id) ?? 0) + 1);
  }

  const leaderWinsAtDayStart = Math.max(0, ...players.map((player) => winsAtDayStart.get(player.id) ?? 0));
  const remainingPossibleWins = playoffPeriods.reduce((total, period) => {
    if (period.status === "complete") return total;
    const periodGames = games.filter((game) => game.scoring_period_id === period.id && !["cancelled", "postponed", "no_contest"].includes(game.status));
    if (period.period_type === "regular") return period.id === target.id ? total : total + period.max_picks;   // this week is each player's own, below
    if (period.id === target.id) {
      return total + periodGames.filter((game) => easternDay(game.kickoff_at) >= day).length;
    }
    return total + Math.max(periodGames.length, period.max_picks);
  }, 0);

  // What a player can still win in the current regular week: its picks not already used on an earlier day, on games from today on.
  const gamesFromToday = games.filter((game) => game.scoring_period_id === target.id && !["cancelled", "postponed", "no_contest"].includes(game.status) && easternDay(game.kickoff_at) >= day).length;
  const thisWeek = (/** @type {string} */ playerId) => {
    if (target.period_type !== "regular") return 0;
    const used = picks.filter((pick) => pick.player_id === playerId && pick.result !== "void" && gameById.get(pick.game_id)?.scoring_period_id === target.id && easternDay(gameById.get(pick.game_id)?.kickoff_at ?? "") < day).length;
    return Math.max(0, Math.min(gamesFromToday, target.max_picks + (extraPicks.get(playerId) ?? 0) - used));
  };

  return {
    applies: true,
    leaderWinsAtDayStart,
    remainingPossibleWins,
    eliminatedPlayerIds: new Set(players.filter((player) => (winsAtDayStart.get(player.id) ?? 0) + (ungraded.get(player.id) ?? 0) + thisWeek(player.id) + remainingPossibleWins < leaderWinsAtDayStart).map((player) => player.id)),
  };
}
