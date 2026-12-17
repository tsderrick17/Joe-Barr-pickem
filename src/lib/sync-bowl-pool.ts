import { seasonYearAt } from "@/lib/season";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { checkpoint } from "@/lib/execution-context";
import { ProviderUnavailable } from "@/lib/provider-unavailable";
import { syncAnnualSchedule } from "./bowl-sync-schedule";
import { syncScheduleAndLines, syncScores } from "./bowl-sync-lines-and-scores";
import { checkBowlScoreCorrections } from "./bowl-score-correction-autopilot";
import { noteOperationalWarning } from "./operational-warnings";
export { BACKUP_WAIT_MINUTES, syncScheduleAndLines } from "./bowl-sync-lines-and-scores";
export { syncAnnualSchedule } from "./bowl-sync-schedule";

async function refreshSeasonStatus(now: Date) {
  const year = seasonYearAt(now);
  const { data: season, error: seasonReadError } = await supabaseAdmin.from("bowl_pool_seasons").select("id, player_visible_at, first_kickoff_at").eq("season_year", year).maybeSingle();
  if (seasonReadError) throw new Error("The Bowl Pool season could not be loaded.");
  if (!season) return;
  const { data: games, error: gamesReadError } = await supabaseAdmin.from("bowl_pool_games").select("status").eq("season_id", season.id);
  if (gamesReadError) throw new Error("Bowl Pool game statuses could not be loaded.");
  const allTerminal = Boolean(games?.length) && games!.every((game) => ["final", "cancelled", "no_contest"].includes(game.status));
  const status = allTerminal ? "complete" : season.first_kickoff_at && now >= new Date(season.first_kickoff_at) ? "live" : now >= new Date(season.player_visible_at) ? "open" : "scheduled";
  const { error: statusError } = await supabaseAdmin.from("bowl_pool_seasons").update({ status, completed_at: status === "complete" ? now.toISOString() : null }).eq("id", season.id);
  if (statusError) throw new Error("The Bowl Pool season status could not be saved.");
}

export async function syncBowlPool(now = new Date()) {
  const evaluatedAt = now.toISOString();
  // A checkpoint before each stage lets a run past its deadline stop instead of starting more work; every stage
  // is idempotent, so the next run simply repeats what was left.
  // ESPN being down must not stop what needs no ESPN (games going live, missing-pick losses, grading, line locks). Each ESPN stage notes the failure,
  // the rest of the run carries on, and the run is then recorded as failed with the reason.
  const espnProblems: ProviderUnavailable[] = [];
  const whenEspnAnswers = async <T,>(fallback: T, stage: () => Promise<T>) => {
    try { return await stage(); } catch (error) {
      if (!(error instanceof ProviderUnavailable)) throw error;
      espnProblems.push(error);
      return fallback;
    }
  };
  checkpoint("annual schedule");
  const scheduleImported = await whenEspnAnswers(0, () => syncAnnualSchedule(now));
  checkpoint("schedule and lines");
  const provider = await syncScheduleAndLines(now);
  checkpoint("scores");
  const scores = await whenEspnAnswers({ finalized: 0, cancelled: 0, heldForBackup: 0, savedOnEspnAlone: 0, disagreements: 0 }, () => syncScores(now));
  // A final ESPN later changes waits for the Commissioner's Apply (competition parity audit, 2026-12-17); a failure here never stops the run.
  checkpoint("score corrections");
  const scoreCorrections = await checkBowlScoreCorrections(now).catch(async (error) => {
    await noteOperationalWarning("bowl_scores", "ESPN's bowl finals could not be compared with the saved ones.", { reason: error instanceof Error ? error.message : String(error) });
    return { compared: 0, open: 0, notified: 0, failed: true };
  });
  checkpoint("kickoff transitions");
  const { data: scheduled, error: scheduleError } = await supabaseAdmin.from("bowl_pool_games").select("id").eq("status", "scheduled").lte("kickoff_at", evaluatedAt);
  if (scheduleError) throw new Error("Bowl Pool kickoff transitions could not be loaded.");
  if (scheduled?.length) {
    const { error } = await supabaseAdmin.from("bowl_pool_games").update({ status: "live" }).in("id", scheduled.map((game) => game.id));
    if (error) throw new Error("Bowl Pool kickoff transitions could not be saved.");
  }
  checkpoint("missing-pick losses");
  const { data: missing, error: missingError } = await supabaseAdmin.rpc("settle_bowl_pool_missing_picks", { evaluated_at: evaluatedAt });
  if (missingError) throw new Error("Bowl Pool missing-pick losses could not be settled.");
  checkpoint("withdrawn drafts");
  const { error: purgeError } = await supabaseAdmin.rpc("purge_withdrawn_bowl_pool_drafts", { evaluated_at: evaluatedAt });
  if (purgeError) throw new Error("Withdrawn Bowl Pool drafts could not be purged.");

  // Grades and their result receipts are saved together in one database call.
  checkpoint("grade final picks");
  const { data: gradedCount, error: gradeError } = await supabaseAdmin.rpc("grade_bowl_pool_final_picks", { evaluated_at: evaluatedAt });
  if (gradeError) throw new Error("Bowl Pool grades could not be saved.");
  const picksGraded = Number(gradedCount ?? 0);

  checkpoint("champion refresh");
  const { data: currentSeason, error: seasonError } = await supabaseAdmin.from("bowl_pool_seasons").select("id").eq("season_year", seasonYearAt(now)).maybeSingle();
  if (seasonError) throw new Error("The Bowl Pool season could not be loaded.");
  if (currentSeason) {
    const { error: championError } = await supabaseAdmin.rpc("refresh_bowl_pool_champion", { target_season_id: currentSeason.id, evaluated_at: evaluatedAt });
    if (championError) throw new Error("The Bowl Pool champion could not be refreshed.");
  }
  await refreshSeasonStatus(now);
  if (espnProblems.length) throw new ProviderUnavailable("ESPN", [...new Set(espnProblems.map((problem) => problem.message))].join(" "));
  return { checkedAt: evaluatedAt, scheduleImported, gamesStarted: scheduled?.length ?? 0, missingPickLosses: Number(missing ?? 0), picksGraded, finalizedGames: scores.finalized, gamesCancelled: scores.cancelled, heldForScoreBackup: scores.heldForBackup, savedOnEspnAlone: scores.savedOnEspnAlone, scoreDisagreements: scores.disagreements, scoreCorrections, ...provider };
}
