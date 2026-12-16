import { bowlPennant } from "./bowl-logos.js";
import { bowlOpeningDay } from "./bowl-opening-day.js";
import { dateFormat } from "./date-format.js";
/**
 * The real clubhouse's room, fed by the pool's own data: the same two reads the classic pages make (the Standings' /api/home and the
 * Slate's /api/board), shaped into what the room shows by itself. Nothing here can show more than those pages do: the standings are
 * wins only, and the only picks lit are the viewer's own (another player's unstarted pick never reaches either read).
 */

import { ET, coverMargin, kickoffLabel, lineFor } from "./game-lines.js";
import { roomTicket } from "./clubhouse-ticket.js";
import { championNames, seasonMoment, seasonTicket } from "./clubhouse-season.js";
import { bowlTicketView } from "./bowl-ticket-view.js";
import { compareStandings } from "./standings-order.js";

export { coverMargin, kickoffLabel, lineFor };

/**
 * @typedef {import("./bowl-ticket-view.js").BowlRead} BowlRead
 * @typedef {import("./bowl-ticket-view.js").BowlReadTeam} BowlReadTeam
 * @typedef {import("./api-contracts").StandingsResponse} StandingsResponse
 * @typedef {import("./api-contracts").SlateGame} SlateGame
 * @typedef {{ id: string, name: string, wins: number, place: number, tied: boolean, move?: number }} PlacedRow
 */

/**
 * Standings by wins, most first (level players with a pick still open first): each with a place (level players share it) and whether it is shared.
 * @param {Array<{ id: string, firstName: string, wins: number, openPicks?: number }>} rows
 * @returns {PlacedRow[]}
 */
export function placedStandings(rows) {
  const sorted = [...rows].sort(compareStandings);
  return sorted.map((row) => {
    const above = sorted.filter((other) => other.wins > row.wins).length;
    const level = sorted.filter((other) => other.wins === row.wins).length;
    return { id: row.id, name: row.firstName, wins: row.wins, place: above + 1, tied: level > 1 };
  });
}

/**
 * Whether Survivor still has a place on the screens: while it runs, and for the week after it is decided (8 days from the crowning,
 * so the winner is called out), never in the playoffs. After that it leaves the Big Board and the clubhouse's poker table.
 * @param {Pick<StandingsResponse, "survivorAvailable" | "isPlayoff" | "survivorComplete" | "survivorCrownedAt">} home
 * @param {number} now
 */
export function survivorStillShown(home, now) {
  if (!home.survivorAvailable || home.isPlayoff) return false;
  if (!home.survivorComplete) return true;
  const crowned = Date.parse(home.survivorCrownedAt ?? "");
  return Number.isNaN(crowned) || now - crowned < 8 * 86_400_000;
}

const easternDay = (/** @type {number} */ ms) => dateFormat("en-CA", { timeZone: ET, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const BOWL_TICKER_DAYS = 3;

/**
 * The line under the Bowl Pool's plate on the poker table in bowl season: "Claim your seat" while you have not joined and seats are still
 * open, "3 to pick" once you have and bowls are still owed, otherwise nothing.
 * @param {BowlRead} payload  the Bowl Pool's read
 * @param {string | null} viewerPlayerId
 * @param {number} now
 */
export function bowlPlateNews(payload, viewerPlayerId, now) {
  if (!payload) return null;
  if (!payload.optedIn) return payload.entryOpen ? "Claim your seat" : null;
  const { owed } = bowlTicketView(payload, { now, viewerPlayerId });
  return owed ? `${owed} to pick` : null;
}

/**
 * The bowls for the room's ticker, from the Bowl Pool's own read: each bowl from three days back to three days ahead (finals with their
 * score and who covered, the rest with their line), by the schools' short names, the bowl's short name over it, and the viewer's own
 * pick lit. A postponed or cancelled bowl, or one with no teams yet, is left off. Only a player in the Bowl Pool sees bowls on the ticker
 * (owner, 2026-12-12: a player not in it does not care about them).
 * @param {BowlRead} payload  the Bowl Pool's read (/api/bowl-pool)
 * @param {number} now
 */
export function bowlTickerGames(payload, now) {
  if (!payload?.optedIn) return [];
  const own = new Map((payload?.ownPicks ?? []).map((pick) => [pick.game_id, pick.selected_team_id]));
  const reach = BOWL_TICKER_DAYS * 86_400_000;
  return (payload?.games ?? []).flatMap((game) => {
    const at = Date.parse(game.kickoff_at ?? "");
    // The school's own abbreviation (ESPN's), or the first letters of its short name when it has none.
    const short = (/** @type {BowlReadTeam | null | undefined} */ team) => team?.abbreviation || String(team?.short_name ?? team?.display_name ?? "").replace(/[^A-Za-z&]/g, "").slice(0, 4).toUpperCase() || null;
    const away = short(game.awayTeam), home = short(game.homeTeam);
    if (!Number.isFinite(at) || Math.abs(at - now) > reach || !away || !home || ["postponed", "cancelled", "no_contest"].includes(game.status ?? "")) return [];
    const awayId = game.away_team_id ?? game.awayTeam?.id, homeId = game.home_team_id ?? game.homeTeam?.id;
    const raw = game.line?.locked_spread;
    const spread = raw === null || raw === undefined || raw === "" ? null : Math.abs(Number(raw));
    const favorite = game.line?.favorite_team_id ?? null;
    const lineOf = (/** @type {string | null | undefined} */ teamId) => (spread === null || !Number.isFinite(spread) || !favorite ? "—" : spread === 0 ? "PK" : `${teamId === favorite ? "-" : "+"}${spread}`);
    const final = game.status === "final" && Number.isInteger(game.away_score) && Number.isInteger(game.home_score);
    /** @type {(teamId: string | null | undefined, score: number, other: number) => boolean} */
    const covered = (teamId, score, other) => (spread === null || !favorite ? score > other : teamId === favorite ? score - other > spread : score + spread > other);
    const pick = own.get(game.id);
    // Both scores are whole numbers once the game is final (checked above).
    const awayScore = /** @type {number} */ (game.away_score), homeScore = /** @type {number} */ (game.home_score);
    // The favourite on top (owner, 2026-12-12: the bowls list the favourite first everywhere): a bowl is mostly at a neutral site, so its
    // "home" team means little. The card's upper slot is still called away; a pick'em keeps the away team there.
    const flip = favorite !== null && favorite === homeId && favorite !== awayId;
    const [upperId, lowerId] = flip ? [homeId, awayId] : [awayId, homeId];
    const [upperScore, lowerScore] = flip ? [homeScore, awayScore] : [awayScore, homeScore];
    return [{
      id: `bowl-${game.id}`,
      kickoff: kickoffLabel(game.kickoff_at),
      at,
      away: flip ? home : away,
      home: flip ? away : home,
      awayLine: lineOf(upperId),
      homeLine: lineOf(lowerId),
      bowl: bowlPennant(game.bowl_name).flag,
      picked: /** @type {"away" | "home" | null} */ (pick ? (pick === upperId ? "away" : pick === lowerId ? "home" : null) : null),
      ...(final ? { final: { away: { score: upperScore, covered: covered(upperId, upperScore, lowerScore) }, home: { score: lowerScore, covered: covered(lowerId, lowerScore, upperScore) } } } : {}),
    }];
  });
}

/**
 * The ticker's order once the bowls are on: today's NFL games first, then today's bowls, then the rest sprinkled through each other (two
 * NFL games, then a bowl), each in kickoff order.
 * @template {{ at?: number }} G
 * @param {G[]} nfl
 * @param {G[]} bowls
 * @param {number} now
 */
export function mergeTicker(nfl, bowls, now) {
  const today = easternDay(now);
  const isToday = (/** @type {G} */ game) => typeof game.at === "number" && Number.isFinite(game.at) && easternDay(game.at) === today;
  const byKickoff = (/** @type {G} */ a, /** @type {G} */ b) => (a.at ?? 0) - (b.at ?? 0);
  const restNfl = nfl.filter((game) => !isToday(game));
  const restBowls = bowls.filter((game) => !isToday(game)).sort(byKickoff);
  /** @type {G[]} */
  const sprinkled = [];
  for (let index = 0, bowl = 0; index < restNfl.length || bowl < restBowls.length; index++) {
    if (index < restNfl.length) sprinkled.push(restNfl[index]);
    if ((index % 2 === 1 || index >= restNfl.length) && bowl < restBowls.length) sprinkled.push(restBowls[bowl++]);
  }
  return [...nfl.filter(isToday), ...bowls.filter(isToday).sort(byKickoff), ...sprinkled];
}

/**
 * Bowl Pool time: from the day the Bowl Pool opens (Eastern; bowlOpeningDay) through January, the Bowl Pool's board is wheeled into the room.
 * @param {string} iso
 */
export function bowlSeason(iso) {
  const parts = dateFormat("en-US", { timeZone: ET, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(iso));
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  return (month === 12 && day >= bowlOpeningDay(year)) || month === 1;
}

/**
 * Each player's move since the last week: how many places they have climbed (positive) or slipped (negative), against the standings as
 * they stood after `before` (every player's wins added up through that week). Nobody moves when there is nothing to compare with.
 * @param {PlacedRow[]} standings
 * @param {Array<{ id: string, firstName: string }>} rows
 * @param {Record<string, number> | null | undefined} before
 */
export function withMovement(standings, rows, before) {
  if (!before) return standings;
  const then = new Map(placedStandings(rows.map((row) => ({ ...row, wins: before[row.id] ?? 0 }))).map((row) => [row.id, row.place]));
  return standings.map((row) => ({ ...row, move: then.has(row.id) ? /** @type {number} */ (then.get(row.id)) - row.place : 0 }));
}

/**
 * The Big Board plate's line: what matters to this player right now about the standings. Leading: by how much (or that it is shared).
 * Otherwise: who leads, and where you are and how far back; with the places you have moved since last week when you have.
 * @param {PlacedRow[]} standings
 * @param {string | null | undefined} viewerId
 */
export function boardNews(standings, viewerId) {
  if (!standings.length) return null;
  const you = standings.find((row) => row.id === viewerId);
  const leaders = standings.filter((row) => row.place === 1);
  const moved = you?.move ? ` · ${you.move > 0 ? "▲" : "▼"}${Math.abs(you.move)}` : "";
  if (you && you.place === 1) {
    if (leaders.length > 1) return `You share the lead${moved}`;
    const next = standings.find((row) => row.place > 1);
    return `You lead by ${next ? you.wins - next.wins : you.wins}${moved}`;
  }
  const lead = leaders.length === 1 ? `${leaders[0].name} leads` : `${leaders.length} lead`;
  return you ? `${lead} · You: ${you.tied ? "T" : ""}${you.place}, ${leaders[0].wins - you.wins} back${moved}` : lead;
}

/**
 * The room's feed, and the viewer's ticket (see clubhouse-ticket.js). `before` is every
 * player's wins through an earlier week, for the standings' week-over-week arrows (see withMovement).
 * @param {{ home: import("./api-contracts").StandingsResponse, board: import("./api-contracts").SlateResponse, before?: Record<string, number> | null }} reads
 */
export function clubhouseFeed({ home, board, before = null }) {
  const standings = withMovement(placedStandings(home.rows ?? []), home.rows ?? [], before);
  const games = board.games ?? [];
  const gameById = new Map(games.map((game) => [game.id, game]));
  /** @type {(game: SlateGame, teamId: string) => string} */
  const abbreviation = (game, teamId) => (teamId === game.awayTeamId ? game.awayTeamAbbreviation : game.homeTeamAbbreviation);

  const mine = (board.myPicks ?? []).flatMap((pick) => gameById.get(pick.gameId) ?? []);
  const myPicks = (board.myPicks ?? []).filter((pick) => gameById.has(pick.gameId));
  const now = Date.parse(board.serverTime ?? home.serverTime ?? new Date().toISOString());
  // Between seasons the ticket and the boards say so (clubhouse-season.js).
  const moment = seasonMoment({ home, board });
  const ticket = seasonTicket(moment, home, roomTicket({ home, board }));
  const owedCount = ticket?.owed ?? 0;
  const pickemChampion = moment?.phase === "off" ? moment.champions.find((champion) => champion.pool === "Pick'em") : null;
  const survivorChampion = moment?.phase === "off" ? moment.champions.find((champion) => champion.pool === "Survivor") : null;

  // Survivor leaves the room when it leaves the classic pages: once it is decided, and for the playoffs.
  const survivorOver = Boolean(home.isPlayoff || home.survivorComplete);
  const survivorRows = home.survivorAvailable && !survivorOver ? home.survivorRows ?? [] : [];
  const stillIn = survivorRows.filter((row) => row.status !== "eliminated").length;
  const meInSurvivor = survivorRows.find((row) => row.playerId === home.viewerPlayerId);

  return {
    feed: {
      week: home.week ?? "",
      standings,
      games: games.map((game) => {
        const awayLine = lineFor(game, game.awayTeamId);
        const homeLine = lineFor(game, game.homeTeamId);
        // Only a final game has a score to show (never a live one), and with it which side covered its line (a push is a miss).
        const decided = game.status === "final" && game.awayScore !== null && game.awayScore !== undefined && game.homeScore !== null && game.homeScore !== undefined;
        /** @type {(score: number | null, other: number | null, line: string, result: "win" | "loss" | null) => { score: number | null, covered: boolean }} */
        const side = (score, other, line, result) => ({ score, covered: result ? result === "win" : (coverMargin(score, other, line) ?? 0) > 0 });
        return {
          id: game.id,
          kickoff: kickoffLabel(game.kickoffAt),
          at: Date.parse(game.kickoffAt ?? ""),
          away: game.awayTeamAbbreviation,
          home: game.homeTeamAbbreviation,
          awayLine,
          homeLine,
          ...(decided ? { final: { away: side(game.awayScore, game.homeScore, awayLine, game.awayResult), home: side(game.homeScore, game.awayScore, homeLine, game.homeResult) } } : {}),
        };
      }),
      mine: mine.map((game, index) => abbreviation(game, myPicks[index].teamId)),
      news: {
        ...(standings.length ? { board: boardNews(standings, home.viewerPlayerId) } : {}),
        ...(moment?.phase === "pre" ? { board: `${moment.year} · Week 1 ${moment.kickoff ?? "soon"}` } : {}),
        ...(pickemChampion ? { board: `${moment?.year} final · ${championNames(pickemChampion.names)} won` } : {}),
        ...(games.length && moment?.phase !== "off" ? { picks: owedCount ? `${owedCount} owed` : "All in" } : {}),
        ...(survivorRows.length ? { survivor: `${stillIn} of ${survivorRows.length} still in${meInSurvivor ? ` · ${meInSurvivor.status === "eliminated" ? "You’re out" : "You’re in"}` : ""}` } : {}),
        ...(survivorChampion ? { survivor: `${championNames(survivorChampion.names)} won ${moment?.year}` } : {}),
      },
      owed: owedCount > 0,
      mail: Boolean(home.newChat),
      bowl: bowlSeason(home.serverTime ?? board.serverTime ?? new Date().toISOString()),
      survivorOver,
      survivorShown: survivorStillShown(home, now),
      // Survivor is being played (not decided, not the playoffs): the poker table is Survivor's while it is.
      survivorActive: Boolean(home.survivorAvailable) && !survivorOver,
      // Between seasons: which moment, the season's year, and (preseason) Week 1's kickoff day.
      ...(moment ? { season: { phase: moment.phase, year: moment.year, kickoff: moment.phase === "pre" ? moment.kickoff : null, champion: pickemChampion ? championNames(pickemChampion.names) : null } } : {}),
    },
    ticket,
  };
}
