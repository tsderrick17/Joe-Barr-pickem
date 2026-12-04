import { poolAbbreviation } from "./nfl-espn-status.js";
import { gradeAtsPick } from "./ats-grading.js";
import { gradeSurvivorPick } from "./survivor-grading.js";

/**
 * Autopilot 5, score corrections (owner, 2026-12-02): ESPN's finals against the pool's saved ones, and what a corrected final would change.
 * Pure, so it is tested without ESPN or the database; the watchdog reads both and the Commissioner decides on Game day.
 */

/** How many days back a saved final is still compared with ESPN's. */
export const CORRECTION_WINDOW_DAYS = 4;

/** @param {unknown} value */
const score = (value) => {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  return null;
};

/**
 * ESPN's finished games with their final scores (pool abbreviations). A game ESPN has not finished, or without both scores, is left out.
 * @param {any} body
 * @returns {Array<{ away: string, home: string, kickoffAt: string, awayScore: number, homeScore: number }>}
 */
export function parseEspnFinals(body) {
  const events = Array.isArray(body?.events) ? body.events : [];
  return events.flatMap((/** @type {any} */ event) => {
    const competition = event?.competitions?.[0];
    const status = competition?.status?.type ?? event?.status?.type;
    if (!status?.completed || !/^STATUS_FINAL/.test(status?.name ?? "")) return [];
    const teams = competition?.competitors ?? [];
    const away = teams.find((/** @type {any} */ team) => team?.homeAway === "away"), home = teams.find((/** @type {any} */ team) => team?.homeAway === "home");
    const kickoffAt = competition?.date ?? event?.date;
    const awayScore = score(away?.score), homeScore = score(home?.score);
    if (!away?.team?.abbreviation || !home?.team?.abbreviation || !kickoffAt || Number.isNaN(Date.parse(kickoffAt)) || awayScore === null || homeScore === null) return [];
    return [{ away: poolAbbreviation(away.team.abbreviation), home: poolAbbreviation(home.team.abbreviation), kickoffAt: new Date(kickoffAt).toISOString(), awayScore, homeScore }];
  });
}

/**
 * ESPN's final for one of the pool's games: same two teams, kickoff within a day.
 * @template {{ away: string, home: string, kickoffAt: string }} T
 * @param {T[]} finals
 * @param {{ away: string | undefined, home: string | undefined, kickoffAt: string }} game
 */
export function findEspnFinal(finals, game) {
  return finals.find((event) => event.away === game.away && event.home === game.home && Math.abs(Date.parse(event.kickoffAt) - Date.parse(game.kickoffAt)) <= 24 * 60 * 60 * 1000) ?? null;
}

/** The results a correction regrades; a void (or any other recorded state) is left alone and never listed. */
const GRADED = new Set(["win", "loss", "pending"]);

/**
 * Every pick a corrected final would change: Pick'em (against the locked line, a push a loss) and Survivor (straight up, a tie a loss). A void
 * pick stays void and is never listed.
 * @param {{ awayTeamId: string, homeTeamId: string, favoriteTeamId: string | null, lockedSpread: number | null, awayScore: number, homeScore: number,
 *   picks: Array<{ player: string, selectedTeamId: string, result: string | null }>, survivorPicks: Array<{ player: string, selectedTeamId: string, result: string | null }> }} input
 */
export function correctionChanges({ awayTeamId, homeTeamId, favoriteTeamId, lockedSpread, awayScore, homeScore, picks, survivorPicks }) {
  /** @type {Array<{ player: string, pool: string, from: string, to: string }>} */
  const changes = [];
  for (const pick of picks) {
    if (!GRADED.has(pick.result ?? "pending")) continue;
    const next = gradeAtsPick({ selectedTeamId: pick.selectedTeamId, favoriteTeamId, lockedSpread, awayTeamId, homeTeamId, awayScore, homeScore });
    if (next !== "pending" && next !== pick.result) changes.push({ player: pick.player, pool: "Pick'em", from: pick.result ?? "pending", to: next });
  }
  for (const pick of survivorPicks) {
    if (!GRADED.has(pick.result ?? "pending")) continue;
    const next = gradeSurvivorPick({ selectedTeamId: pick.selectedTeamId, awayTeamId, homeTeamId, awayScore, homeScore });
    if (next !== "pending" && next !== pick.result) changes.push({ player: pick.player, pool: "Survivor", from: pick.result ?? "pending", to: next });
  }
  return changes.sort((left, right) => left.pool.localeCompare(right.pool) || left.player.localeCompare(right.player));
}

/** One line saying what changes, for the alert and the card. @param {Array<{ player: string, pool: string, from: string, to: string }>} changes */
export function changesLine(changes) {
  if (!changes.length) return "It changes no pick's result.";
  return `It changes ${changes.length} pick${changes.length === 1 ? "" : "s"}: ${changes.map((change) => `${change.player} (${change.pool}) ${change.from} → ${change.to}`).join(", ")}.`;
}

/**
 * The alert for corrections ESPN has confirmed.
 * @param {Array<{ matchup: string, week: string, saved: string, espn: string, changes: Array<{ player: string, pool: string, from: string, to: string }> }>} corrections
 */
export function composeCorrectionAlert(corrections) {
  const verdict = corrections.length === 1 ? `ESPN changed the final of ${corrections[0].matchup}` : `ESPN changed ${corrections.length} final scores`;
  const lines = [
    ...corrections.flatMap((item) => [`${item.matchup} (${item.week}): saved ${item.saved}, ESPN now ${item.espn}.`, changesLine(item.changes)]),
    "Nothing changes until you choose: Apply or Keep as is, on Game day.",
  ];
  const pushBody = `${corrections.map((item) => `${item.matchup} ${item.saved} → ${item.espn}`).join(" · ")}. Apply or keep it on Game day.`;
  return { verdict, lines, pushBody };
}
