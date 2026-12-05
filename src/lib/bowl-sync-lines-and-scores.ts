import { seasonYearAt } from "@/lib/season";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { lineIsDueToLock, lockedSpreadFromOdds } from "@/lib/bowl-line-policy";
import { espnGameIsCancelled, espnGameIsFinal } from "@/lib/bowl-pool-espn-schedule.js";
import { noteOperationalWarning } from "@/lib/operational-warnings";
import { backupPostseasonGames } from "@/lib/bowl-score-backup";
import { backupVerdict } from "@/lib/bowl-score-backup-match.js";
import { providerEvents, normalizedTeamName, joinedTeamName, teamIdFor, espnPostseasonEvents } from "./bowl-sync-sources";

// The Bowl sync's game-day work: matching lines and locking them on time, and settling what ESPN reports as final or cancelled.

/** How long a final ESPN calls waits for the backup to have it too before ESPN's score is saved alone (owner, 2026-12-03). */
export const BACKUP_WAIT_MINUTES = 30;

function parseScore(value: string | number | null | undefined) {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  return null;
}

/** Matches games to the Odds API (when enabled) and locks each official line once its game-day lock time has come. Exported for tests. */
export async function syncScheduleAndLines(now: Date) {
  const seasonYear = seasonYearAt(now);
  const { data: season, error: seasonReadError } = await supabaseAdmin.from("bowl_pool_seasons").select("id").eq("season_year", seasonYear).maybeSingle();
  if (seasonReadError) throw new Error("The Bowl Pool season could not be loaded.");
  if (!season) return { scheduleGames: 0, linesLocked: 0 };
  const { data: games, error: gamesReadError } = await supabaseAdmin.from("bowl_pool_games").select("id, kickoff_at, line_lock_at, odds_event_id, away_team_id, home_team_id, away:bowl_pool_teams!bowl_pool_games_away_team_id_fkey(display_name), home:bowl_pool_teams!bowl_pool_games_home_team_id_fkey(display_name)").eq("season_id", season.id).in("status", ["scheduled", "live"]);
  if (gamesReadError) throw new Error("Bowl Pool games could not be loaded.");
  if (!games?.length) return { scheduleGames: 0, linesLocked: 0 };
  const events = await providerEvents("sports/americanfootball_ncaaf/odds", { regions: "us", markets: "spreads", oddsFormat: "american", dateFormat: "iso" });
  const { data: lockedLines, error: lockedLinesReadError } = await supabaseAdmin.from("bowl_pool_game_lines").select("game_id, favorite_team_id, source_spread, locked_spread, source, source_captured_at, locked_at").in("game_id", games.map((game) => game.id));
  if (lockedLinesReadError) throw new Error("Bowl Pool lines could not be loaded.");
  const lineByGame = new Map((lockedLines ?? []).map((line) => [line.game_id, line]));
  const alreadyLocked = new Set((lockedLines ?? []).filter((line) => line.locked_at).map((line) => line.game_id));
  const used = new Set<string>(); let scheduleGames = 0; let linesLocked = 0;
  // Makes a game's preliminary line official. Callers check that its lock time has come; a line that is already locked is left alone, and the history
  // row is written only when this run really locked it (so a repeat run adds nothing).
  const lockProvisional = async (gameId: string) => {
    const provisional = lineByGame.get(gameId);
    if (!provisional || alreadyLocked.has(gameId)) return false;
    const lockedAt = now.toISOString();
    const { data: locked, error: fallbackError } = await supabaseAdmin.from("bowl_pool_game_lines").update({ locked_at: lockedAt }).eq("game_id", gameId).is("locked_at", null).select("game_id");
    if (fallbackError || !locked?.length) return false;
    alreadyLocked.add(gameId);
    const { error: historyError } = await supabaseAdmin.from("bowl_pool_spread_history").insert({ game_id: gameId, favorite_team_id: provisional.favorite_team_id, source_spread: provisional.source_spread, pool_spread: provisional.locked_spread, source: provisional.source, captured_at: provisional.source_captured_at });
    if (historyError) await noteOperationalWarning("bowl_scores", "A Bowl Pool line-history snapshot could not be saved.", { gameId });
    linesLocked += 1;
    return true;
  };
  for (const game of games) {
    const match = events.filter((event) => !used.has(event.id)).map((event) => ({ event, distance: Math.abs(new Date(event.commence_time).getTime() - new Date(game.kickoff_at).getTime()) })).filter(({ event, distance }) => distance <= 6 * 60 * 60 * 1000 && normalizedTeamName(event.away_team) === normalizedTeamName(joinedTeamName(game.away)) && normalizedTeamName(event.home_team) === normalizedTeamName(joinedTeamName(game.home))).sort((a, b) => a.distance - b.distance)[0];
    if (!match || match.distance > 6 * 60 * 60 * 1000) {
      // No odds match (always the case while the Odds API is off): the ESPN line saved by the schedule pull becomes official only on game day.
      if (lineIsDueToLock(game.line_lock_at, now, alreadyLocked.has(game.id))) await lockProvisional(game.id);
      continue;
    }
    used.add(match.event.id);
    const event = match.event;
    const teamRows = await Promise.all([event.away_team, event.home_team].map(async (name) => {
      return teamIdFor(name, `ncaaf:${name}`);
    }));
    if (!teamRows[0] || !teamRows[1]) continue;
    const { error: gameError } = await supabaseAdmin.from("bowl_pool_games").update({ odds_event_id: event.id, away_team_id: teamRows[0], home_team_id: teamRows[1] }).eq("id", game.id);
    if (gameError) continue;
    scheduleGames += 1;
    if (!lineIsDueToLock(game.line_lock_at, now, alreadyLocked.has(game.id))) continue;
    const outcome = event.bookmakers?.flatMap((bookmaker) => bookmaker.markets ?? []).find((market) => market.key === "spreads")?.outcomes ?? [];
    const favorite = outcome.find((row) => typeof row.point === "number" && row.point < 0) ?? outcome.find((row) => typeof row.point === "number" && row.point === 0 && row.name === event.home_team);
    if (!favorite || typeof favorite.point !== "number") {
      await lockProvisional(game.id);
      continue;
    }
    const favoriteId = favorite.name === event.away_team ? teamRows[0] : favorite.name === event.home_team ? teamRows[1] : null;
    if (!favoriteId) continue;
    const sourceSpread = Math.abs(favorite.point);
    const lockedSpread = lockedSpreadFromOdds(sourceSpread);
    const { error: lineError } = await supabaseAdmin.from("bowl_pool_game_lines").upsert({ game_id: game.id, favorite_team_id: favoriteId, source_spread: sourceSpread, locked_spread: lockedSpread, source: "The Odds API", source_captured_at: now.toISOString(), locked_at: now.toISOString() }, { onConflict: "game_id" });
    if (!lineError) {
      const { error: historyError } = await supabaseAdmin.from("bowl_pool_spread_history").insert({ game_id: game.id, favorite_team_id: favoriteId, source_spread: sourceSpread, pool_spread: lockedSpread, source: "The Odds API", captured_at: now.toISOString() });
      if (historyError) await noteOperationalWarning("bowl_scores", "A Bowl Pool line-history snapshot could not be saved.", { gameId: game.id });
      linesLocked += 1;
    }
  }
  return { scheduleGames, linesLocked };
}

/**
 * Settles what ESPN reports for the games still awaiting a result. Only ESPN's "final" status is a result: a cancelled game can carry a 0-0 score, which is never
 * graded. A game ESPN lists as cancelled is cancelled here the way the Commissioner's Cancelled button does it, but only on the second run in a row that sees it so
 * (espn_cancelled_seen_at keeps the first sighting and is cleared as soon as ESPN stops saying it), so one odd answer from ESPN changes nothing. A postponed game is
 * left to the Commissioner; the overdue-final alert names it.
 */
export async function syncScores(now: Date) {
  const { data: games, error: gamesReadError } = await supabaseAdmin.from("bowl_pool_games").select("id, bowl_name, provider_game_id, espn_cancelled_seen_at, espn_final_seen_at").in("status", ["scheduled", "live"]);
  if (gamesReadError) throw new Error("Bowl Pool games awaiting scores could not be loaded.");
  const tally = { finalized: 0, cancelled: 0, heldForBackup: 0, savedOnEspnAlone: 0, disagreements: 0 };
  if (!games?.length) return tally;
  // ESPN says when a game is final. Its score is saved once the second source, CollegeFootballData, has the same game final with the same score
  // for each side (owner, 2026-12-03); with no backup set up, ESPN's final stands alone. The backup is read at most once a run, only when needed.
  const espnEvents = await espnPostseasonEvents(seasonYearAt(now), "scores");
  let backup: Awaited<ReturnType<typeof backupPostseasonGames>> | undefined;
  const backupGames = async () => (backup === undefined ? (backup = await backupPostseasonGames(seasonYearAt(now))) : backup);
  const markFinalSeen = async (gameId: string, value: string | null) => {
    const { error } = await supabaseAdmin.from("bowl_pool_games").update({ espn_final_seen_at: value }).eq("id", gameId);
    if (error) await noteOperationalWarning("bowl_scores", "A Bowl Pool game's wait for the score backup could not be saved.", { gameId, code: error.code });
  };
  for (const game of games) {
    const espnEvent = espnEvents.find((candidate) => `espn:${candidate.id}` === game.provider_game_id);
    if (espnEvent && espnGameIsCancelled(espnEvent)) {
      // Never settled from a score.
      if (!game.espn_cancelled_seen_at) {
        const { error } = await supabaseAdmin.from("bowl_pool_games").update({ espn_cancelled_seen_at: now.toISOString() }).eq("id", game.id).is("espn_cancelled_seen_at", null);
        if (error) await noteOperationalWarning("bowl_scores", "A Bowl Pool game ESPN lists as cancelled could not be marked.", { gameId: game.id, code: error.code });
      } else {
        const { error } = await supabaseAdmin.rpc("record_bowl_game_cancelled_by_espn", { target_game_id: game.id });
        if (error) await noteOperationalWarning("bowl_scores", "A Bowl Pool game ESPN lists as cancelled could not be cancelled.", { gameId: game.id, code: error.code });
        else tally.cancelled += 1;
      }
      continue;
    }
    if (espnEvent && game.espn_cancelled_seen_at) {
      const { error } = await supabaseAdmin.from("bowl_pool_games").update({ espn_cancelled_seen_at: null }).eq("id", game.id);
      if (error) await noteOperationalWarning("bowl_scores", "A Bowl Pool game's cancellation mark could not be cleared.", { gameId: game.id, code: error.code });
    }
    const competition = espnEvent?.competitions?.[0];
    const completed = Boolean(espnEvent && espnGameIsFinal(espnEvent));
    const competitors = competition?.competitors ?? [];
    const away = competitors.find((competitor) => competitor.homeAway === "away") ?? competitors[0];
    const home = competitors.find((competitor) => competitor.homeAway === "home") ?? competitors[1];
    const awayScore = parseScore(away?.score);
    const homeScore = parseScore(home?.score);
    if (!completed || awayScore === null || homeScore === null) {
      // ESPN took its final back: the wait for the backup starts again when it says final again.
      if (espnEvent && game.espn_final_seen_at) await markFinalSeen(game.id, null);
      continue;
    }
    const verdict = backupVerdict(espnEvent!, await backupGames());
    const firstSeen = game.espn_final_seen_at ? Date.parse(game.espn_final_seen_at) : null;
    if (verdict.state === "disagree") {
      // Two sources, two scores: nothing is graded until they agree. The Commissioner is told, and the overdue-final alert follows at six hours.
      tally.disagreements += 1;
      if (firstSeen === null) await markFinalSeen(game.id, now.toISOString());
      await noteOperationalWarning("bowl_scores", "ESPN and CollegeFootballData disagree on a bowl's final score; it is not graded until they agree.", { bowl: game.bowl_name, gameId: game.id, espn: `${awayScore}-${homeScore}`, backup: `${verdict.backup!.away}-${verdict.backup!.home}` });
      continue;
    }
    if (verdict.state === "pending") {
      if (firstSeen === null) { await markFinalSeen(game.id, now.toISOString()); tally.heldForBackup += 1; continue; }
      if (now.getTime() - firstSeen < BACKUP_WAIT_MINUTES * 60 * 1000) { tally.heldForBackup += 1; continue; }
      // The backup never had it final within the wait: ESPN's final is saved alone, as it was before there was a backup, and the Commissioner is told.
      tally.savedOnEspnAlone += 1;
      await noteOperationalWarning("bowl_scores", "A bowl was graded on ESPN's score alone: CollegeFootballData did not have it final within the wait.", { bowl: game.bowl_name, waitMinutes: BACKUP_WAIT_MINUTES, gameId: game.id, espn: `${awayScore}-${homeScore}` });
    }
    const { error } = await supabaseAdmin.from("bowl_pool_games").update({ status: "final", away_score: awayScore, home_score: homeScore, finalized_at: now.toISOString() }).eq("id", game.id);
    if (!error) tally.finalized += 1;
  }
  return tally;
}
