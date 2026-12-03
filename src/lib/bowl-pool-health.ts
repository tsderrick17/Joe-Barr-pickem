import { currentSeasonYear } from "@/lib/season";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { assessBowlPoolIntegrity } from "@/lib/bowl-pool-integrity";
import { assessBowlPoolSettlement } from "@/lib/bowl-pool-reconciliation.js";
import { bowlPoolPrelaunchHealthResult } from "@/lib/bowl-pool-health-gate.js";

export async function checkBowlPoolHealth() {
  const { data: season, error: seasonError } = await supabaseAdmin.from("bowl_pool_seasons").select("id, player_visible_at").eq("season_year", currentSeasonYear()).maybeSingle();
  if (seasonError) throw seasonError;
  if (!season) return { configured: false, healthy: true, problems: [], integrity: null, settlement: null };
  const earlyResult = bowlPoolPrelaunchHealthResult(season);
  if (earlyResult) return earlyResult;
  const { data: games, error: gamesError } = await supabaseAdmin.from("bowl_pool_games").select("id,kickoff_at,line_lock_at,order_index,status,away_team_id,home_team_id,bowl_name,is_cfp").eq("season_id", season.id).order("kickoff_at");
  if (gamesError) throw gamesError;
  if (!(games ?? []).length) return { configured: true, healthy: false, problems: ["Bowl Pool has no games after player visibility."], integrity: null, settlement: null };
  const gameIds = (games ?? []).map((game) => game.id);
  const { data: entries, error: entriesError } = await supabaseAdmin.from("bowl_pool_entries").select("id,status").eq("season_id", season.id);
  if (entriesError) throw entriesError;
  const entryIds = (entries ?? []).map((entry) => entry.id);
  const [linesResult, picksResult, resultsResult] = await Promise.all([
    gameIds.length ? supabaseAdmin.from("bowl_pool_game_lines").select("game_id").not("locked_at", "is", null).in("game_id", gameIds) : Promise.resolve({ data: [], error: null }),
    entryIds.length ? supabaseAdmin.from("bowl_pool_picks").select("entry_id,game_id,result").in("entry_id", entryIds) : Promise.resolve({ data: [], error: null }),
    gameIds.length ? supabaseAdmin.from("bowl_pool_game_results").select("entry_id,game_id,result").in("game_id", gameIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (linesResult.error || picksResult.error || resultsResult.error) throw linesResult.error ?? picksResult.error ?? resultsResult.error;
  const integrity = assessBowlPoolIntegrity(games ?? [], linesResult.data ?? []);
  const settlementGames = (games ?? []).filter((game) => game.status === "final");
  const settlement = assessBowlPoolSettlement({ games: settlementGames, entries: entries ?? [], picks: picksResult.data ?? [], results: resultsResult.data ?? [], lines: linesResult.data ?? [] });
  const issues = [...integrity.issues, ...settlement.problems.map((message: string) => ({ kind: "settlement", message }))];
  return { configured: true, healthy: integrity.healthy && settlement.healthy, problems: [...integrity.problems, ...settlement.problems], issues, integrity, settlement };
}
