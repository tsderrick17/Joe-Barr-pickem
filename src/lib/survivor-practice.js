import { gradeSurvivorPick } from "./survivor-grading.js";

/**
 * The Commissioner's Survivor practice ticket (owner, 2026-12-03): the week's real games on the Survivor half of the ticket, as though the
 * Commissioner were still alive. Practice picks are kept apart from the pool (public.survivor_practice_picks) and never count.
 *
 * @typedef {{ weekId: string, week: string, teamId: string, team: string, result: "W" | "L" | null }} PracticePick
 */

/**
 * "Week 12" -> 12, for the ticket's "USED WK 12".
 * @param {string | null | undefined} name
 */
function weekNumber(name) {
  const found = /(\d+)/.exec(name ?? "");
  return found ? Number(found[1]) : null;
}

/**
 * The real board view of this week, turned into the practice ticket: Survivor always open to play, the teams used in other practice weeks
 * marked, this week's practice team as the sent pick, and a team locked once its game kicks off (as Survivor locks it).
 * @param {import("./board-view.js").BoardView} view
 * @param {PracticePick[]} picks
 * @returns {import("./board-view.js").BoardView}
 */
export function practiceView(view, picks) {
  const thisWeek = picks.find((pick) => pick.weekId === view.weekId) ?? null;
  const usedBefore = new Map(picks.filter((pick) => pick.weekId !== view.weekId).map((pick) => [pick.teamId, weekNumber(pick.week)]));
  /** @type {import("./board-view.js").BoardView["survivor"]["teams"]} */
  const teams = {};
  for (const [abbr, { gameId, teamId }] of Object.entries(view.ids)) {
    const game = view.games.find((item) => item.id === gameId);
    const locked = Boolean(game?.kickedOff) || (Boolean(game?.postponed) && abbr !== thisWeek?.team);
    const used = usedBefore.has(teamId);
    teams[abbr] = { free: !locked && !used, usedWeek: used ? usedBefore.get(teamId) ?? null : null, used, locked };
  }
  return {
    ...view,
    canPick: view.games.some((game) => !game.kickedOff),
    mine: { picks: [], survivor: thisWeek?.team ?? null },
    survivor: { playing: true, out: false, outWeek: null, left: 32 - usedBefore.size, teams },
    champion: null,
  };
}

/**
 * A practice pick's result, graded by Survivor's own rule (src/lib/survivor-grading.js: straight up, a tie is a loss), once the game is final.
 * @param {{ status: string, away_team_id: string, home_team_id: string, away_score: number | null, home_score: number | null }} game
 * @param {string} teamId
 * @returns {"W" | "L" | null}
 */
export function practiceResult(game, teamId) {
  if (game.status !== "final") return null;
  const grade = gradeSurvivorPick({ selectedTeamId: teamId, awayTeamId: game.away_team_id, homeTeamId: game.home_team_id, awayScore: game.away_score, homeScore: game.home_score });
  return grade === "win" ? "W" : grade === "loss" ? "L" : null;
}

/**
 * The real Big Board with the practice pick in the Commissioner's own Survivor cell, so the Survivor column can be watched through a week
 * (owner, 2026-12-04): PICK while a team is still to choose, the team's logo once chosen, lit green or red when its game is final (straight
 * up, as Survivor grades it). Everyone else's row is the pool's own. Nothing here is saved or shown to anyone else.
 * @param {import("./board-view.js").BoardView} real the real board view of this week
 * @param {import("./board-view.js").BoardView} practice the same week as practiceView made it
 * @returns {import("./board-view.js").BoardView}
 */
export function practiceBoard(real, practice) {
  const team = practice.mine.survivor;
  const game = team ? practice.games.find((item) => item.away === team || item.home === team) : null;
  const open = practice.canPick && Object.values(practice.survivor.teams).some((item) => item.free);
  /** @type {import("./board-view.js").SurvivorCell} */
  const cell = team ? { kind: "pick", team, result: game?.results[team]?.su ?? null } : open ? { kind: "owed" } : { kind: "none" };
  return { ...real, showSurvivor: true, rows: real.rows.map((row) => (row.you ? { ...row, survivor: cell } : row)) };
}
