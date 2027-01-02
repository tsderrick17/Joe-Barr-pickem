import { bowlColumnName, bowlDisruptionLabel, bowlGameNote, bowlMatchupTeamLabels, bowlTeamName } from "./bowl-pool.js";
import { bowlPennant } from "./bowl-logos.js";
import { bowlPennantColors } from "./bowl-pennant.js";
import { dateFormat } from "./date-format.js";

/**
 * The Bowl ticket (the clubhouse's Bowl Pool) drawn from the Bowl Pool's own read (/api/bowl-pool), the same one the classic page and the
 * Bowl Card use, so it can never show more than they do. A pick is "favorite" or "underdog", as the classic page saves it.
 *
 * @typedef {"favorite" | "underdog"} BowlSide
 * @typedef {"owed" | "picked" | "missed" | "done" | "off" | "waiting"} BowlRowState
 *   owed: still open and no saved pick; picked: still open, picked; missed: kicked off with no pick (a loss); done: kicked off with a
 *   pick; off: postponed, cancelled or no contest, nothing to pick;
 *   waiting: a playoff game whose teams are not set yet, nothing to pick until they are.
 * @typedef {{ side: BowlSide, teamId: string | null, name: string, long: boolean, line: string, score: number | null, covered: boolean | null, colors: { primary: string, secondary: string } | null }} BowlTeamCell   // colors: the school's own, once the import saved them
 * @typedef {{ id: string, bowl: string, flag: string, logo: string | null, cloth: string | null, hoist: string | null, day: string, time: string, place: string,
 *   cells: BowlTeamCell[], locked: boolean, final: boolean, note: string | null, state: BowlRowState, mine: BowlSide | null,
 *   result: "W" | "L" | null, tiebreaker: boolean, playoff: boolean,
 *   round: "First Round" | "Second Round" | "Quarterfinal" | "Semifinal" | "Championship" | null }} BowlTicketGame
 * @typedef {{ kind: "pick", team: string, result: "W" | "L" | null } | { kind: "hidden" } | { kind: "none", result: "W" | "L" | null, missed?: boolean }} BowlSheetCell
 *
 * The parts of the Bowl Pool's read this file uses:
 * @typedef {{ id?: string | null, abbreviation?: string | null, short_name?: string | null, full_name?: string | null, display_name?: string | null, primary_color?: string | null, secondary_color?: string | null }} BowlReadTeam
 * @typedef {{ id: string, bowl_name?: string | null, provider_game_id?: string | null, is_cfp?: boolean | null, kickoff_at?: string | null, time_confirmed?: boolean | null,
 *   status?: string | null, away_score?: number | null, home_score?: number | null, away_team_id?: string | null, home_team_id?: string | null,
 *   awayTeam?: BowlReadTeam | null, homeTeam?: BowlReadTeam | null, line?: { locked_spread?: number | string | null, favorite_team_id?: string | null } | null,
 *   venue_city?: string | null, venue_state?: string | null }} BowlReadGame
 * @typedef {{ game_id: string, selected_team_id: string, result?: string | null }} BowlReadPick
 * @typedef {{ games?: BowlReadGame[], season?: { championship_game_id?: string | null } | null, ownPicks?: BowlReadPick[],
 *   standings?: Array<{ playerId: string, playerName: string, wins?: number | null, losses?: number | null, trophies?: string[], holdsTrophy?: boolean, tiebreakerTotal?: number | null }>,
 *   entry?: { championship_total_guess?: number | null } | null, optedIn?: boolean, entryOpen?: boolean,
 *   publicPicks?: Array<BowlReadPick & { playerId: string }>, privatePickMarkers?: Array<{ playerId: string, game_id: string }>,
 *   automaticResults?: Array<{ playerId: string, game_id: string, result: string | null }> } | null | undefined} BowlRead
 */

const EASTERN_DAY = dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
const EASTERN_TIME = dateFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const OFF = new Set(["postponed", "cancelled", "no_contest"]);

const awayIdOf = (/** @type {BowlReadGame} */ game) => game.away_team_id ?? game.awayTeam?.id ?? null;
const homeIdOf = (/** @type {BowlReadGame} */ game) => game.home_team_id ?? game.homeTeam?.id ?? null;
/** Whether both teams are set. Until they are (a playoff game waiting on the round before it) nobody can pick it and nobody has a pick on it.
 * @param {BowlReadGame} game */
export const bowlTeamsSet = (game) => Boolean(awayIdOf(game) && homeIdOf(game));
/** The favourite's team id: the line's favourite when it is one of the two teams, else the away team (before there is a line, or a line
 * whose favourite is neither school). The two sides are therefore always the two different teams, never both the same side.
 * @param {BowlReadGame} game */
function favoriteIdOf(game) {
  const awayId = awayIdOf(game), homeId = homeIdOf(game), lined = game.line?.favorite_team_id ?? null;
  return lined && (lined === awayId || lined === homeId) ? lined : awayId ?? homeId;
}

/**
 * The side a team is, for a game (by its place when the team is not known yet: the away team is the favourite unless the home team is).
 * @param {BowlReadGame} game @param {string | null | undefined} teamId @param {"away" | "home" | null} [place]
 * @returns {BowlSide}
 */
function sideOf(game, teamId, place = null) {
  const favorite = favoriteIdOf(game);
  if (teamId) return teamId === favorite ? "favorite" : "underdog";
  const homeFavored = favorite !== null && favorite === homeIdOf(game);
  return (place === "home") === homeFavored ? "favorite" : "underdog";
}

/**
 * A game's two teams with the favourite first.
 * @template {{ side: BowlSide }} T
 * @param {[T, T]} pair  away, home
 * @returns {[T, T]}
 */
function favoriteFirst([away, home]) {
  return home.side === "favorite" && away.side !== "favorite" ? [home, away] : [away, home];
}

/**
 * The team a side is, for a game.
 * @param {BowlReadGame} game @param {BowlSide} side
 */
export function bowlTeamForSide(game, side) {
  const awayId = awayIdOf(game);
  const homeId = homeIdOf(game);
  const favorite = favoriteIdOf(game);
  const id = side === "favorite" ? favorite : favorite === awayId ? homeId : awayId;
  return { id, team: id === awayId ? game.awayTeam : game.homeTeam };
}

/**
 * The line as a pick of `side` reads it: "-3.5" for the favourite, "+3.5" for the underdog, "—" before the line is set.
 * @param {BowlReadGame} game @param {BowlSide} side
 */
function lineFor(game, side) {
  const raw = game.line?.locked_spread;
  if (raw === null || raw === undefined || raw === "") return "—";
  const value = Math.abs(Number(raw));
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return "PK";
  return `${side === "favorite" ? "-" : "+"}${value}`;
}

/**
 * The viewer's saved picks, by game.
 * @param {BowlRead} payload
 */
export function bowlSavedPicks(payload) {
  const games = payload?.games ?? [];
  /** @type {Record<string, BowlSide>} */
  const saved = {};
  for (const pick of payload?.ownPicks ?? []) {
    const game = games.find((candidate) => candidate.id === pick.game_id);
    if (game) saved[pick.game_id] = sideOf(game, pick.selected_team_id);
  }
  return saved;
}

/**
 * The title game when the season has not named it yet: the game called the National Championship, or else the last playoff game.
 * @param {BowlReadGame[]} games
 */
export function titleGameId(games) {
  const named = games.find((game) => /national championship/i.test(game.bowl_name ?? ""));
  if (named) return named.id;
  const playoff = games.filter((game) => game.is_cfp).sort((a, b) => Date.parse(b.kickoff_at ?? "") - Date.parse(a.kickoff_at ?? ""));
  return playoff[0]?.id ?? null;
}

/**
 * Each playoff game's round. A game that says its round (its schedule key or name: "cfp-2026-first-round-1", "cfp-2027-orange-semifinal",
 * "CFP First Round 2") takes that round, the same as the Bowl Card's (QF) and (SF). Any other game ESPN marks as the College Football
 * Playoff's, less the title game, goes by kickoff order: the last two are the semifinals, the four before them the quarterfinals,
 * any earlier the first round. The title game is the Championship.
 * @param {BowlReadGame[]} games  the Bowl Pool's games
 * @param {string | null} championshipId
 * @returns {Map<string, "First Round" | "Second Round" | "Quarterfinal" | "Semifinal" | "Championship">}
 */
export function cfpRounds(games, championshipId) {
  /** @type {Map<string, "First Round" | "Second Round" | "Quarterfinal" | "Semifinal" | "Championship">} */
  const rounds = new Map();
  /** @type {BowlReadGame[]} */
  const unnamed = [];
  for (const game of games) {
    if (game.id === championshipId) continue;
    const said = `${game.provider_game_id ?? ""} ${game.bowl_name ?? ""}`;
    if (/first[ -]round/i.test(said)) rounds.set(game.id, "First Round");
    else if (/second[ -]round/i.test(said)) rounds.set(game.id, "Second Round");
    else if (/quarterfinal/i.test(said)) rounds.set(game.id, "Quarterfinal");
    else if (/semifinal/i.test(said)) rounds.set(game.id, "Semifinal");
    else if (game.is_cfp) unnamed.push(game);
    // Not marked as the playoff's: the Bowl Card's own (QF) or (SF) by the bowl's name, so the Picks tab never says less than the Sheet (owner, 2026-12-09).
    else if (bowlColumnName(game).endsWith("(QF)")) rounds.set(game.id, "Quarterfinal");
    else if (bowlColumnName(game).endsWith("(SF)")) rounds.set(game.id, "Semifinal");
  }
  unnamed.sort((a, b) => Date.parse(a.kickoff_at ?? "") - Date.parse(b.kickoff_at ?? ""));
  // By kickoff order: the last two the semifinals, the four before them the quarterfinals; in the 24-team playoff (more than 14 such games)
  // the eight before those the second round; any earlier the first round.
  const n = unnamed.length;
  unnamed.forEach((game, index) => rounds.set(game.id, index >= n - 2 ? "Semifinal" : index >= n - 6 ? "Quarterfinal" : n > 14 && index >= n - 14 ? "Second Round" : "First Round"));
  if (championshipId) rounds.set(championshipId, "Championship");
  return rounds;
}

/**
 * @param {BowlRead} payload  the Bowl Pool's read
 * @param {{ now?: number, viewerPlayerId?: string | null }} [options]
 */
export function bowlTicketView(payload, { now = Date.now(), viewerPlayerId = null } = {}) {
  const saved = bowlSavedPicks(payload);
  // The title game carries the tiebreaker. The season names it once ESPN's feed has called it the National Championship; until then it is
  // the game named so, or else the last playoff game, so the tiebreaker can always be entered.
  const championshipId = payload?.season?.championship_game_id ?? titleGameId(payload?.games ?? []);
  const rounds = cfpRounds(payload?.games ?? [], championshipId);
  const ownResults = new Map((payload?.ownPicks ?? []).map((pick) => [pick.game_id, pick.result]));
  /** @type {BowlTicketGame[]} */
  const games = (payload?.games ?? []).map((game) => {
    const kickoff = game.kickoff_at ? Date.parse(game.kickoff_at) : NaN;
    const off = OFF.has(game.status ?? "");
    const locked = off || (Number.isFinite(kickoff) && now >= kickoff);
    const final = game.status === "final" && Number.isInteger(game.away_score) && Number.isInteger(game.home_score);
    const pennant = bowlPennant(game.bowl_name);
    /** @type {(team: BowlReadTeam | null | undefined, teamId: string | null | undefined, score: number | null | undefined, place: "away" | "home") => BowlTeamCell} */
    const cell = (team, teamId, score, place) => {
      const side = sideOf(game, teamId, place);
      /** @type {boolean | null} */
      let covered = null;
      if (final && game.line?.locked_spread != null && teamId) {
        // Both scores are whole numbers once the game is final (checked above).
        const own = /** @type {number} */ (score), other = /** @type {number} */ (teamId === game.away_team_id ? game.home_score : game.away_score);
        const spread = Math.abs(Number(game.line.locked_spread));
        covered = side === "favorite" ? own - other > spread : own + spread > other;
      }
      const colors = team?.primary_color ? (({ primary, secondary }) => ({ primary, secondary }))(bowlPennantColors(team)) : null;
      const fit = bowlCellName(bowlTeamName(team));
      return { side, teamId: teamId ?? null, name: fit.name, long: fit.long, line: lineFor(game, side), score: final ? score ?? null : null, covered, colors };
    };
    const mine = saved[game.id] ?? null;
    const result = ownResults.get(game.id) === "win" ? "W" : ownResults.get(game.id) === "loss" ? "L" : null;
    /** @type {BowlRowState} */
    const state = off ? "off" : locked ? (mine ? "done" : "missed") : mine ? "picked" : bowlTeamsSet(game) ? "owed" : "waiting";
    return {
      id: game.id,
      bowl: (game.bowl_name || "Bowl game").replace(/\s+presented by .*$/i, "").replace(/\s*\((QF|SF)\)$/, ""),   // the round is said in the gold tag above
      ...pennant,
      day: Number.isFinite(kickoff) ? EASTERN_DAY.format(new Date(kickoff)).toUpperCase().replace(",", "") : "DATE TBD",
      time: Number.isFinite(kickoff) && game.time_confirmed !== false ? EASTERN_TIME.format(new Date(kickoff)) : "Time TBD",
      place: [game.venue_city, game.venue_state].filter(Boolean).join(", "),
      // The favourite first, the way the Bowl Sheet and the Bowl Card list a game (owner, 2026-12-12); a pick'em keeps the away team first.
      cells: favoriteFirst([cell(game.awayTeam, game.away_team_id ?? game.awayTeam?.id, game.away_score, "away"), cell(game.homeTeam, game.home_team_id ?? game.homeTeam?.id, game.home_score, "home")]),
      locked,
      final,
      note: bowlDisruptionLabel(game.status) ?? bowlGameNote(game, new Date(now)) ?? null,
      state,
      mine,
      result: result ?? (state === "missed" && final ? "L" : null),
      tiebreaker: game.id === championshipId,
      playoff: rounds.has(game.id) || /\bcfp\b|playoff|first round|quarterfinal|semifinal/i.test(game.bowl_name ?? ""),
      round: rounds.get(game.id) ?? null,
    };
  });
  const decided = games.filter((game) => game.final || game.state === "off").length;
  const standings = (payload?.standings ?? []).map((row) => ({ id: row.playerId, name: row.playerName, wins: row.wins ?? 0, losses: row.losses ?? 0, trophies: row.trophies ?? [], holdsTrophy: Boolean(row.holdsTrophy), tiebreaker: Number.isInteger(row.tiebreakerTotal) ? row.tiebreakerTotal : null, you: row.playerId === viewerPlayerId }));
  const ranked = standings.map((row) => {
    const place = standings.findIndex((other) => other.wins === row.wins) + 1;
    return { ...row, place, tied: standings.filter((other) => other.wins === row.wins).length > 1 };
  });
  const guess = payload?.entry?.championship_total_guess;
  // The countdown in the header runs to the first bowl's kickoff only, and only while that time is set and still ahead (owner, 2026-12-11:
  // first game only, then it disappears).
  const kickoffs = (payload?.games ?? []).filter((game) => game.kickoff_at && !OFF.has(game.status ?? "")).map((game) => ({ at: Date.parse(game.kickoff_at ?? ""), confirmed: game.time_confirmed !== false })).filter((k) => Number.isFinite(k.at)).sort((a, b) => a.at - b.at);
  const first = kickoffs[0];
  return {
    firstKickoffAt: first && first.confirmed && first.at > now ? first.at : null,
    sheet: bowlSheet(payload, games, ranked, now, viewerPlayerId),
    optedIn: Boolean(payload?.optedIn),
    entryOpen: Boolean(payload?.entryOpen),
    games,
    saved,
    guess: guess === null || guess === undefined ? "" : String(guess),
    tiebreakerLocked: games.some((game) => game.tiebreaker && game.locked),
    total: games.length,
    decided,
    owed: games.filter((game) => game.state === "owed").length,
    picked: games.filter((game) => game.state === "picked").length,   // still to play and already picked: with the picks owed, the bowls left
    standings: ranked,
  };
}

/**
 * The whole Bowl Pool on one sheet, as the Standings page's Bowl Card has it: a row per player in standings order, a column per bowl. A
 * bowl that has kicked off shows the school each player took, in the result's colour (green won, red lost, amber not yet final); before
 * kickoff another player's pick is never shown: a lit lamp says one is in, an unlit lamp that there is none yet. Your own row shows your
 * own picks all along. It reads only what the Bowl Pool's read already gives (picks after kickoff, markers before).
 * @param {BowlRead} payload
 * @param {BowlTicketGame[]} games
 * @param {Array<{ id: string, name: string, trophies?: string[], holdsTrophy?: boolean, wins: number, losses: number, you: boolean, place: number, tied: boolean, tiebreaker?: number | null }>} standings
 * @param {number} now
 * @param {string | null} viewerPlayerId
 * @returns {{ games: Array<{ id: string, name: string, day: string, locked: boolean, matchup: Array<{ team: string, line: string }> }>, startIndex: number, rows: Array<{ id: string, name: string, trophies?: string[], holdsTrophy?: boolean, wins: number, losses: number, place: number, tied: boolean, tiebreaker: number | null, you: boolean, cells: BowlSheetCell[] }> }}
 */
function bowlSheet(payload, games, standings, now, viewerPlayerId) {
  const raw = new Map((payload?.games ?? []).map((game) => [game.id, game]));
  // Each school by its short abbreviation (ESPN's), or the Bowl Card's name for it when it has none.
  /** @type {(gameId: string, teamId: string | null | undefined) => string} */
  const teamLabel = (gameId, teamId) => {
    const game = raw.get(gameId);
    if (!game || !teamId) return "?";
    const away = teamId === (game.away_team_id ?? game.awayTeam?.id);
    const team = away ? game.awayTeam : game.homeTeam;
    if (team?.abbreviation) return team.abbreviation;
    const [awayLabel, homeLabel] = bowlMatchupTeamLabels(game.awayTeam, game.homeTeam);
    return away ? awayLabel : homeLabel;
  };
  // The matchup under each bowl's name, as the Bowl Card heads its columns and the Big Board writes a pick: the favourite over the
  // underdog, each school's short name with its own line ("OSU -3.5" over "IND +3.5"; "PK" for a pick'em; "—" before there is a line).
  const matchup = (/** @type {BowlReadGame | undefined} */ game) => {
    if (!game) return [];
    const awayId = game.away_team_id ?? game.awayTeam?.id ?? null, homeId = game.home_team_id ?? game.homeTeam?.id ?? null;
    const raw = game.line?.locked_spread;
    const spread = raw === null || raw === undefined || raw === "" ? null : Math.abs(Number(raw));
    const lined = game.line?.favorite_team_id;
    const favorite = lined && (lined === awayId || lined === homeId) ? lined : awayId;
    const underdog = favorite === awayId ? homeId : awayId;
    const lineOf = (/** @type {boolean} */ isFavorite) => (spread === null || !Number.isFinite(spread) ? "—" : spread === 0 ? "PK" : `${isFavorite ? "-" : "+"}${spread}`);
    return [{ team: favorite ? teamLabel(game.id, favorite) : "TBD", line: lineOf(true) }, { team: underdog ? teamLabel(game.id, underdog) : "TBD", line: lineOf(false) }];
  };
  const shown = new Map((payload?.publicPicks ?? []).map((pick) => [`${pick.playerId}:${pick.game_id}`, pick]));
  const markers = new Set((payload?.privatePickMarkers ?? []).map((pick) => `${pick.playerId}:${pick.game_id}`));
  const automatic = new Map((payload?.automaticResults ?? []).map((result) => [`${result.playerId}:${result.game_id}`, result.result]));
  const mine = new Map((payload?.ownPicks ?? []).map((pick) => [pick.game_id, pick]));
  /** @type {(result: string | null | undefined) => "W" | "L" | null} */
  const mark = (result) => (result === "win" ? "W" : result === "loss" ? "L" : null);
  return {
    // The Bowl Card's name, its (QF) or (SF) from the schedule's own round.
    games: games.map((game) => {
      // Without a sponsor's "presented by …" tail, as the ticket says it: "Rose Bowl Game presented by Prudential (SF)" took five lines.
      const full = bowlColumnName(raw.get(game.id) ?? {}), round = full.match(/\s*\((QF|SF)\)$/)?.[0] ?? "", base = full.replace(/\s*\((QF|SF)\)$/, "").replace(/\s+presented by .*$/i, ""), name = base + round;
      return { id: game.id, name: game.round === "Quarterfinal" ? `${base} (QF)` : game.round === "Semifinal" ? `${base} (SF)` : name, day: game.day, locked: game.locked, matchup: matchup(raw.get(game.id)) };
    }),
    // Where the sheet opens (owner, 2026-12-16): the last bowl that has ended (final or called off) as its first column; -1 before any has.
    startIndex: games.findLastIndex((game) => game.final || game.state === "off"),
    rows: standings.map((row) => ({
      id: row.id, name: row.name, trophies: row.trophies, holdsTrophy: row.holdsTrophy, wins: row.wins, losses: row.losses, place: row.place, tied: row.tied, tiebreaker: row.tiebreaker ?? null, you: row.id === viewerPlayerId,
      cells: games.map((game) => /** @returns {BowlSheetCell} */ {
        const key = `${row.id}:${game.id}`;
        const own = row.id === viewerPlayerId ? mine.get(game.id) : null;
        const pick = own ? { selected_team_id: own.selected_team_id, result: own.result } : shown.get(key);
        if (pick) return { kind: "pick", team: teamLabel(game.id, pick.selected_team_id), result: mark(pick.result) };
        if (automatic.has(key)) return { kind: "none", result: mark(automatic.get(key)) };
        if (!game.locked && markers.has(key)) return { kind: "hidden" };
        // kicked off with no pick: a miss (a loss once graded); before kickoff, simply none yet
        return { kind: "none", result: game.locked && row.id === viewerPlayerId && game.state === "missed" ? "L" : null, missed: game.locked };
      }),
    })),
  };
}

/**
 * A school's name as its ticket box shows it (owner, 2026-12-09): a one- or two-letter first word ("C Michigan", "UL Monroe") stays on the
 * line with the word after it, and a name with a word too long for the box ("Northwestern") is marked long so the box sets it smaller
 * instead of running it under the spread.
 * @param {string} name
 */
export function bowlCellName(name) {
  const joined = name.replace(/^(\S{1,2}) (?=\S)/, "$1 ");
  const longest = Math.max(0, ...joined.split(" ").map((word) => word.length));
  return { name: joined, long: longest >= 10 };
}
