import { supabaseAdmin } from "@/lib/supabase-admin";
import { calculatePlayoffEligibility, eliminationApplies, gapIsWideEnough } from "./playoff-math.js";
import { loadExtraPicks } from "./pick-allowances";
import { dateFormat } from "./date-format.js";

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

async function liveEligibility(seasonId: string, targetPeriodId: string, players: Player[], periods: Parameters<typeof calculatePlayoffEligibility>[0]["periods"], extraPicks?: Map<string, number>) {
  const periodIds = periods.map((period) => period.id);
  const [gamesRead, picksRead] = await Promise.all([
    supabaseAdmin.from("games").select("id, scoring_period_id, kickoff_at, status").in("scoring_period_id", periodIds),
    readSeasonPicks(periodIds),
  ]);
  if (gamesRead.error || picksRead.error || !gamesRead.data || !picksRead.data) {
    throw new Error("Playoff eligibility could not be calculated.");
  }
  return calculatePlayoffEligibility({ players, periods, games: gamesRead.data, picks: picksRead.data, targetPeriodId, extraPicks });
}

async function readSeasonPicks(periodIds: string[]) {
  const rows: Array<{ player_id: string; game_id: string; result: string }> = [];
  for (let from = 0; ; from += 1000) {
    const page = await supabaseAdmin.from("picks").select("player_id, game_id, result").in("scoring_period_id", periodIds).neq("result", "void").order("id").range(from, from + 999);
    if (page.error || !page.data) return { data: null, error: page.error ?? new Error("Picks could not be read.") };
    rows.push(...page.data);
    if (page.data.length < 1000) return { data: rows, error: null };
  }
}

export async function loadPlayoffEligibility(seasonId: string, targetPeriodId: string, players: Player[]) {
  const { data: periods, error: periodsError } = await supabaseAdmin
    .from("scoring_periods")
    .select("id, display_order, period_type, status, max_picks")
    .eq("season_id", seasonId)
    .order("display_order");
  if (periodsError || !periods) throw new Error("Playoff eligibility could not be calculated.");

  const target = periods.find((period) => period.id === targetPeriodId);
  // The regular season has no snapshot: the same day-start math runs live (owner, 2026-12-28), and scratchEliminatedPicks voids what it must.
  if (target?.period_type === "regular" && eliminationApplies(target)) {
    const won = await supabaseAdmin.rpc("pickem_season_win_totals", { target_season_id: seasonId });
    if (won.error) throw new Error("Pick'em eligibility could not be calculated.");
    const winsBy = new Map((won.data ?? []).map((row) => [row.player_id, row.wins]));
    const wins = players.map((player) => winsBy.get(player.id) ?? 0);
    if (!gapIsWideEnough(periods, target.display_order, wins)) return { applies: true, eliminatedPlayerIds: new Set<string>(), forfeitedPlayerIds: new Set<string>() };
    const extra = await loadExtraPicks(targetPeriodId);
    if (!extra) throw new Error("Pick'em eligibility could not be calculated.");
    return { ...(await liveEligibility(seasonId, targetPeriodId, players, periods, extra)), forfeitedPlayerIds: new Set<string>() };
  }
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

const easternDay = (value: string | Date) => dateFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));

/**
 * Regular season: a player who can no longer tie at the start of today has every pick from today on voided, with a record of each (in the
 * playoffs the database does this as it takes the day's snapshot). Run by the score sync before anything is graded.
 */
export async function scratchEliminatedPicks() {
  const { data: period, error: periodError } = await supabaseAdmin.from("scoring_periods").select("id, season_id, status, period_type, display_order").eq("status", "active").eq("period_type", "regular").maybeSingle();
  if (periodError) throw new Error("Pick'em eligibility could not be prepared.");
  if (!period || !eliminationApplies(period)) return 0;
  const { data: players, error: playersError } = await supabaseAdmin.from("players").select("id").eq("active", true);
  if (playersError || !players) throw new Error("Pick'em eligibility could not be prepared.");
  const { eliminatedPlayerIds } = await loadPlayoffEligibility(period.season_id, period.id, players);
  if (!eliminatedPlayerIds.size) return 0;
  const { data: pending, error: pendingError } = await supabaseAdmin.from("picks").select("id, player_id, game_id").eq("scoring_period_id", period.id).eq("result", "pending").in("player_id", [...eliminatedPlayerIds]);
  if (pendingError || !pending) throw new Error("An eliminated player's picks could not be read.");
  if (!pending.length) return 0;
  const { data: games, error: gamesError } = await supabaseAdmin.from("games").select("id, kickoff_at").in("id", pending.map((pick) => pick.game_id));
  if (gamesError || !games) throw new Error("An eliminated player's games could not be read.");
  const today = easternDay(new Date());
  const later = new Set(games.filter((game) => easternDay(game.kickoff_at) >= today).map((game) => game.id));
  const scratched = pending.filter((pick) => later.has(pick.game_id));
  if (!scratched.length) return 0;
  const { error: voidError } = await supabaseAdmin.from("picks").update({ result: "void" }).in("id", scratched.map((pick) => pick.id)).eq("result", "pending");
  if (voidError) throw new Error("An eliminated player's picks could not be voided.");
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert(scratched.map((pick) => ({
    actor_player_id: null, action: "season_pick_scratched", entity_type: "pick", entity_id: pick.id,
    details: { player_id: pick.player_id, game_id: pick.game_id, scoring_period_id: period.id, effective_game_day: today, reason: "Player could no longer tie for the lead when this game day began." },
  })));
  if (auditError) console.error("Voided picks were not written to the history.", { code: auditError.code });
  return scratched.length;
}
