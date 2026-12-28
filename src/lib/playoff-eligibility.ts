import { supabaseAdmin } from "@/lib/supabase-admin";
import { calculatePlayoffEligibility } from "./playoff-math.js";

type Player = { id: string };
type SnapshotRow = {
  player_id: string;
  is_eligible: boolean;
  leader_wins_at_day_start: number;
  remaining_possible_wins: number;
};

/** Players who have forfeited this season's Pick'em playoffs (and not been reinstated by the Commissioner). */
export async function loadForfeitedPlayerIds(seasonId: string) {
  const { data, error } = await supabaseAdmin.from("pickem_forfeits").select("player_id").eq("season_id", seasonId).is("reversed_at", null);
  if (error) throw new Error("Playoff forfeits could not be loaded safely.");
  return new Set((data ?? []).map((row) => row.player_id));
}

async function liveEligibility(seasonId: string, targetPeriodId: string, players: Player[], periods: Parameters<typeof calculatePlayoffEligibility>[0]["periods"]) {
  const periodIds = periods.map((period) => period.id);
  const [gamesRead, picksRead] = await Promise.all([
    supabaseAdmin.from("games").select("id, scoring_period_id, kickoff_at, status").in("scoring_period_id", periodIds),
    supabaseAdmin.from("picks").select("player_id, game_id, result").in("scoring_period_id", periodIds).in("result", ["win", "pending"]),
  ]);
  if (gamesRead.error || picksRead.error || !gamesRead.data || !picksRead.data) {
    throw new Error("Playoff eligibility could not be calculated.");
  }
  return calculatePlayoffEligibility({ players, periods, games: gamesRead.data, picks: picksRead.data, targetPeriodId });
}

export async function loadPlayoffEligibility(seasonId: string, targetPeriodId: string, players: Player[]) {
  const { data: periods, error: periodsError } = await supabaseAdmin
    .from("scoring_periods")
    .select("id, display_order, period_type, status, max_picks")
    .eq("season_id", seasonId)
    .order("display_order");
  if (periodsError || !periods) throw new Error("Playoff eligibility could not be calculated.");

  const target = periods.find((period) => period.id === targetPeriodId);
  const applies = target?.period_type === "playoff" && target.status === "active";
  // A forfeit can only exist once the playoffs have opened, so earlier weeks never ask.
  const forfeitedPlayerIds = target?.period_type === "playoff" ? await loadForfeitedPlayerIds(seasonId) : new Set<string>();
  if (!applies) return { ...calculatePlayoffEligibility({ players, periods, games: [], picks: [], targetPeriodId }), forfeitedPlayerIds };

  // The database creates an immutable, Eastern-game-day snapshot before it
  // answers the page or pick-save request. Every request during that day then
  // reads the same decision, even after early games have finished.
  const { data: snapshotRun, error: snapshotError } = await supabaseAdmin.rpc(
    "snapshot_playoff_day_eligibility",
    { target_scoring_period_id: targetPeriodId },
  );
  if (snapshotError) throw new Error("Playoff eligibility could not be snapshotted safely.");
  const snapshotDay = snapshotRun?.[0]?.snapshot_day as string | undefined;
  // No snapshot is taken on a day without a playoff game, or while an earlier day is still being graded. The same
  // math then runs without saving or voiding anything, so a player who can no longer catch the leader is out as soon
  // as the playoffs open; the next game day's snapshot records it.
  if (!snapshotDay) return { ...(await liveEligibility(seasonId, targetPeriodId, players, periods)), forfeitedPlayerIds };

  const { data: snapshotRows, error: rowsError } = await supabaseAdmin
    .from("playoff_day_eligibility")
    .select("player_id, is_eligible, leader_wins_at_day_start, remaining_possible_wins")
    .eq("scoring_period_id", targetPeriodId)
    .eq("game_day", snapshotDay);
  if (rowsError || !snapshotRows || snapshotRows.length !== players.length) {
    throw new Error("Playoff eligibility could not be loaded safely.");
  }

  const rows = snapshotRows as SnapshotRow[];
  return {
    applies: true,
    snapshotDay,
    leaderWinsAtDayStart: rows[0]?.leader_wins_at_day_start ?? 0,
    remainingPossibleWins: rows[0]?.remaining_possible_wins ?? 0,
    eliminatedPlayerIds: new Set(rows.filter((row) => !row.is_eligible).map((row) => row.player_id)),
    forfeitedPlayerIds,
  };
}
