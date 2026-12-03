import { NextRequest, NextResponse } from "next/server";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";
import { readJsonObject } from "@/lib/request-validation";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { practiceResult } from "@/lib/survivor-practice.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (value: unknown) => (typeof value === "string" && UUID.test(value) ? value : null);

/** The Commissioner's Survivor practice picks this season, each with its week, its team and its result. Kept apart from the pool. */
export async function GET(request: NextRequest) {
  const access = await commissionerAccess(request);
  if (!access.ok) return accessDenied(access);
  const { data: season } = await supabaseAdmin.from("seasons").select("id").order("year", { ascending: false }).limit(1).maybeSingle();
  if (!season) return NextResponse.json({ picks: [] });
  const { data: periods, error: periodsError } = await supabaseAdmin.from("scoring_periods").select("id, display_name, display_order").eq("season_id", season.id);
  if (periodsError) return NextResponse.json({ error: "Survivor practice could not be loaded." }, { status: 500 });
  const weekIds = (periods ?? []).map((period) => period.id);
  const { data: rows, error } = weekIds.length
    ? await supabaseAdmin.from("survivor_practice_picks").select("scoring_period_id, game_id, team_id").eq("player_id", access.player.id).in("scoring_period_id", weekIds)
    : { data: [], error: null };
  if (error) return NextResponse.json({ error: "Survivor practice could not be loaded." }, { status: 500 });
  if (!rows?.length) return NextResponse.json({ picks: [] });
  const [games, teams] = await Promise.all([
    supabaseAdmin.from("games").select("id, status, away_team_id, home_team_id, away_score, home_score").in("id", rows.map((row) => row.game_id)),
    supabaseAdmin.from("teams").select("id, abbreviation").in("id", rows.map((row) => row.team_id)),
  ]);
  if (games.error || teams.error) return NextResponse.json({ error: "Survivor practice could not be loaded." }, { status: 500 });
  const week = new Map((periods ?? []).map((period) => [period.id, period]));
  const game = new Map((games.data ?? []).map((row) => [row.id, row]));
  const team = new Map((teams.data ?? []).map((row) => [row.id, row.abbreviation]));
  const order = (row: { scoring_period_id: string }) => week.get(row.scoring_period_id)?.display_order ?? 0;
  const picks = [...rows].sort((a, b) => order(a) - order(b)).map((row) => ({
    weekId: row.scoring_period_id, week: week.get(row.scoring_period_id)?.display_name ?? "",
    teamId: row.team_id, team: team.get(row.team_id) ?? "", result: game.get(row.game_id) ? practiceResult(game.get(row.game_id)!, row.team_id) : null,
  }));
  return NextResponse.json({ picks });
}

/** Save this week's practice team. Survivor's own rules are checked in the database (save_survivor_practice_pick). */
export async function PUT(request: NextRequest) {
  const access = await commissionerAccess(request);
  if (!access.ok) return accessDenied(access);
  const input = await readJsonObject(request);
  const weekId = id(input?.weekId), gameId = id(input?.gameId), teamId = id(input?.teamId);
  if (!weekId || !gameId || !teamId) return NextResponse.json({ error: "Choose a team for this week." }, { status: 400 });
  const { error } = await supabaseAdmin.rpc("save_survivor_practice_pick", { target_player_id: access.player.id, target_period_id: weekId, target_game_id: gameId, target_team_id: teamId });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
