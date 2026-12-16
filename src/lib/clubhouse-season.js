import { ET } from "./game-lines.js";
import { dateFormat } from "./date-format.js";

/**
 * The clubhouse between seasons (audit O1, owner-approved mockups 2026-12-12). Two moments the room has to say something of its own:
 *
 *  off-season  from the graded Super Bowl to August 1 (the database's season phase): the season is over. Your ticket becomes the season's
 *              final, the champions of each pool in gold, and its stub opens the Trophy Room. The Big Board reads "2026 · FINAL" with the
 *              Pick'em champion on top, and the lines board says when the pool is back.
 *  preseason   August 1 until Week 1 kicks off (Week 1, still upcoming): the new season's ticket, its places waiting. Before the
 *              schedule is in there is still a ticket (the places, "Soon"); the Big Board is everyone at nothing, under the kickoff date.
 *
 * Anything else (the season under way) is null, and the room is as it always is.
 *
 * @typedef {import("./api-contracts").StandingsResponse} StandingsResponse
 * @typedef {import("./api-contracts").SlateResponse} SlateResponse
 * @typedef {{ pool: "Pick'em" | "Survivor" | "Bowl Pool", names: string[] }} Champion
 * @typedef {{ phase: "off", year: number, champions: Champion[] } | { phase: "pre", year: number, kickoff: string | null }} SeasonMoment
 */

/** The year in Eastern time of an ISO moment. */
const easternYear = (/** @type {string} */ iso) => Number(dateFormat("en-US", { timeZone: ET, year: "numeric" }).format(new Date(iso)));

/** A day as the room prints it: "Thu Sep 9". */
export function dayLabel(/** @type {string} */ iso) {
  return dateFormat("en-US", { timeZone: ET, weekday: "short", month: "short", day: "numeric" }).format(new Date(iso)).replace(",", "");
}

/**
 * Who won each pool in `year`, from the titles the Standings already carry on every player ("'26-27 Pick'em Champion", "'26 Survivor
 * Co-Champion"; see championship-title.ts). Survivor falls back to the season's own champion's name. A pool nobody won is left out.
 * @param {StandingsResponse} home
 * @param {number} year
 * @returns {Champion[]}
 */
export function seasonChampions(home, year) {
  const yy = String(year % 100).padStart(2, "0");
  const span = `${yy}-${String((year + 1) % 100).padStart(2, "0")}`;
  /** @type {(title: string) => string[]} */
  const holders = (title) => (home.rows ?? []).filter((row) => (row.trophies ?? []).some((held) => held.startsWith(title))).map((row) => row.firstName);
  /** @type {Champion[]} */
  const champions = [
    { pool: "Pick'em", names: holders(`'${span} Pick'em `) },
    { pool: "Survivor", names: holders(`'${yy} Survivor `) },
    { pool: "Bowl Pool", names: holders(`'${span} Bowl Pool `) },
  ];
  const survivor = champions[1];
  if (!survivor.names.length && home.survivorChampionName) survivor.names = [home.survivorChampionName];
  return champions.filter((champion) => champion.names.length);
}

/** One name, two joined, or how many share it. */
export function championNames(/** @type {string[]} */ names) {
  return names.length <= 2 ? names.join(" & ") : `${names.length} share`;
}

/**
 * Which moment between seasons it is, if any.
 * @param {{ home: StandingsResponse, board: SlateResponse }} reads
 * @returns {SeasonMoment | null}
 */
export function seasonMoment({ home, board }) {
  const now = home.serverTime ?? board.serverTime ?? new Date().toISOString();
  const year = home.seasonYear ?? easternYear(now);
  if (home.seasonPhase === "off_season") return { phase: "off", year, champions: seasonChampions(home, year) };
  if (!home.isPlayoff && /^week 1$/i.test(home.week ?? "") && home.weekStatus === "upcoming") {
    const first = (board.games ?? []).map((game) => game.kickoffAt).filter(Boolean).sort()[0];
    return { phase: "pre", year, kickoff: first ? dayLabel(first) : null };
  }
  return null;
}

/**
 * The ticket between seasons. Off-season: the champions, the stub opening the Trophy Room. Preseason: the week's own ticket once the
 * schedule is in (only its heading says the new season), or before then the places it will have, waiting.
 * @param {SeasonMoment | null} moment
 * @param {StandingsResponse} home
 * @param {any} ticket the week's own ticket (clubhouse-ticket.js), or null
 */
export function seasonTicket(moment, home, ticket) {
  if (!moment) return ticket;
  if (moment.phase === "off") {
    const places = moment.champions.length
      ? moment.champions.map((champion) => ({ label: championNames(champion.names), note: champion.pool.toUpperCase(), state: "in", champion: true }))
      : [{ label: "Trophy Room", note: "OPEN", state: "in", champion: true }];
    return { places, lamps: [], survivor: false, owed: 0, status: { label: "Champions", text: "" }, action: "ROOM", stub: "TROPHY", open: "trophies", title: { week: `${moment.year} season`, name: "FINAL" } };
  }
  const title = { week: `${moment.year} · Week 1`, name: "YOUR TICKET" };
  if (ticket) return { ...ticket, title };
  const waiting = (/** @type {string} */ label, survivor = false) => ({ label, note: moment.kickoff ? moment.kickoff.replace(/^\w+ /, "").toUpperCase() : "SOON", state: "off", ...(survivor ? { survivor: true } : {}) });
  const places = [...Array.from({ length: Math.max(1, home.maxPicks ?? 2) }, (_, index) => waiting(`Pick ${index + 1}`)), ...(home.survivorAvailable ? [waiting("Survivor", true)] : [])];
  return { places, lamps: places.map(() => "off"), survivor: Boolean(home.survivorAvailable), owed: 0, status: { label: "Opens", text: "Soon" }, action: "VIEW", stub: "SOON", title };
}
