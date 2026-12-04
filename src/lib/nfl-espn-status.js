import { getWeekStartKey } from "./schedule-time.js";

/**
 * Autopilot 2 (owner, 2026-11-29): ESPN's own word on an NFL game being postponed, cancelled or moved. The rules are pure, so they are tested
 * without ESPN; the watchdog reads the scoreboard and acts on what they decide.
 */

/**
 * @typedef {{ away: string, home: string, kickoffAt: string, status: string }} EspnGame
 */

/**
 * ESPN's abbreviations where they differ from the pool's.
 * @type {Record<string, string>}
 */
const ESPN_TO_POOL = { WSH: "WAS" };
/**
 * @param {string} espn
 */
export const poolAbbreviation = (espn) => ESPN_TO_POOL[espn] ?? espn;

/**
 * ESPN's status names, as the pool reads them. Anything else is not a disruption.
 * @type {Record<string, string>}
 */
const STATUS = {
  STATUS_POSTPONED: "postponed",
  STATUS_CANCELED: "cancelled",
  STATUS_CANCELLED: "cancelled",
  STATUS_SCHEDULED: "scheduled",
  STATUS_IN_PROGRESS: "live",
  STATUS_HALFTIME: "live",
  STATUS_END_PERIOD: "live",
  STATUS_DELAYED: "live",
  STATUS_RAIN_DELAY: "live",
  STATUS_FINAL: "final",
  STATUS_FINAL_OVERTIME: "final",
  STATUS_SUSPENDED: "suspended",
};

/**
 * The games on an ESPN NFL scoreboard: each as its two teams (the pool's abbreviations), its kickoff and what ESPN says of it.
 * @param {any} body
 * @returns {Array<{ away: string, home: string, kickoffAt: string, status: string }>}
 */
export function parseScoreboard(body) {
  const events = Array.isArray(body?.events) ? body.events : [];
  return events.flatMap((/** @type {any} */ event) => {
    const competition = event?.competitions?.[0];
    const teams = competition?.competitors ?? [];
    const away = teams.find((/** @type {any} */ team) => team?.homeAway === "away")?.team?.abbreviation;
    const home = teams.find((/** @type {any} */ team) => team?.homeAway === "home")?.team?.abbreviation;
    const kickoffAt = competition?.date ?? event?.date;
    const name = competition?.status?.type?.name ?? event?.status?.type?.name;
    if (!away || !home || !kickoffAt || !name || Number.isNaN(Date.parse(kickoffAt))) return [];
    return [{ away: poolAbbreviation(away), home: poolAbbreviation(home), kickoffAt: new Date(kickoffAt).toISOString(), status: STATUS[name] ?? "other" }];
  });
}

/**
 * ESPN's game for one of the pool's: the same two teams, within ten days of its kickoff (a postponement can move it that far).
 * @param {EspnGame[]} events
 * @param {{ away: string, home: string, kickoffAt: string }} game
 */
export function findEspnGame(events, game) {
  const near = (/** @type {EspnGame} */ event) => Math.abs(Date.parse(event.kickoffAt) - Date.parse(game.kickoffAt)) <= 10 * 24 * 60 * 60 * 1000;
  return events.find((event) => event.away === game.away && event.home === game.home && near(event)) ?? null;
}

/** Two checks at least this far apart must agree before anything is recorded. */
export const CONFIRM_AFTER_MS = 10 * 60 * 1000;

/**
 * What to do about one game. `seen` is the last thing ESPN was seen saying of it that is still waiting for a second look ({ status, kickoffAt,
 * at }), or null.
 *  - "seen": ESPN says something new; remember it and look again later;
 *  - "record": ESPN has said postponed or cancelled twice, at least CONFIRM_AFTER_MS apart (and the game is not already so);
 *  - "reschedule": a postponed game has a new kickoff in its own pool week, twice;
 *  - "moved": a postponed game has a new kickoff in a later pool week, twice (moved by the next step of the autopilot);
 *  - null: nothing to do.
 * A game already final, or one ESPN cannot find, is never touched.
 * @param {{ game: { status: string, kickoffAt: string, gameweekKey?: string }, espn: { status: string, kickoffAt: string } | null, seen: { status: string, kickoffAt: string, at: string } | null, now: Date }} facts
 */
export function decideDisruption({ game, espn, seen, now }) {
  if (!espn || game.status === "final" || game.status === "cancelled" || game.status === "no_contest") return null;
  const confirmed = (/** @type {{ status: string, kickoffAt: string }} */ what) => Boolean(seen && seen.status === what.status && seen.kickoffAt === what.kickoffAt && now.getTime() - Date.parse(seen.at) >= CONFIRM_AFTER_MS);
  const observation = { status: espn.status, kickoffAt: espn.kickoffAt };

  if ((espn.status === "postponed" || espn.status === "cancelled") && game.status !== espn.status) {
    return confirmed(observation) ? { type: "record", status: espn.status } : sameAsSeen(seen, observation) ? null : { type: "seen", ...observation };
  }
  if (game.status === "postponed" && (espn.status === "scheduled" || espn.status === "live") && espn.kickoffAt !== game.kickoffAt && Date.parse(espn.kickoffAt) > now.getTime()) {
    const sameWeek = getWeekStartKey(new Date(espn.kickoffAt)) === (game.gameweekKey ?? getWeekStartKey(new Date(game.kickoffAt)));   // the week the game is pinned to
    if (!confirmed(observation)) return sameAsSeen(seen, observation) ? null : { type: "seen", ...observation };
    return sameWeek ? { type: "reschedule", kickoffAt: espn.kickoffAt } : { type: "moved", kickoffAt: espn.kickoffAt };
  }
  return null;
}

/**
 * @param {{ status: string, kickoffAt: string } | null} seen
 * @param {{ status: string, kickoffAt: string }} observation
 */
const sameAsSeen = (seen, observation) => Boolean(seen && seen.status === observation.status && seen.kickoffAt === observation.kickoffAt);

/**
 * The ESPN scoreboard's date range (YYYYMMDD-YYYYMMDD) covering the given kickoffs, a day either side.
 * @param {string[]} kickoffs
 */
export function scoreboardRange(kickoffs) {
  const times = kickoffs.map((value) => Date.parse(value)).filter(Number.isFinite);
  const day = (/** @type {number} */ time) => new Date(time).toISOString().slice(0, 10).replaceAll("-", "");
  return `${day(Math.min(...times) - 24 * 60 * 60 * 1000)}-${day(Math.max(...times) + 24 * 60 * 60 * 1000)}`;
}
