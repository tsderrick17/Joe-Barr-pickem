import { readJsonObject } from "@/lib/request-validation";
import { parseBowlException } from "@/lib/request-bodies";
import { NextRequest, NextResponse } from "next/server";
import { seasonYearAt } from "@/lib/season";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { cancelQueuedBowlReminders } from "@/lib/bowl-reminders";

async function seasonGames() {
  const year = seasonYearAt();
  const { data: season } = await supabaseAdmin.from("bowl_pool_seasons").select("id").eq("season_year", year).maybeSingle();
  if (!season) return [];
  const { data: games, error } = await supabaseAdmin.from("bowl_pool_games").select("id, bowl_name, kickoff_at, status, away_team_id, home_team_id").eq("season_id", season.id).order("kickoff_at");
  if (error || !games) throw new Error("Bowl Pool exceptions could not be loaded.");
  const teamIds = [...new Set(games.flatMap((game) => [game.away_team_id, game.home_team_id]).filter((id): id is string => Boolean(id)))];
  const { data: teams, error: teamError } = teamIds.length ? await supabaseAdmin.from("bowl_pool_teams").select("id, display_name").in("id", teamIds) : { data: [], error: null };
  if (teamError) throw new Error("Bowl Pool team details could not be loaded.");
  const names = new Map((teams ?? []).map((team) => [team.id, team.display_name]));
  return games.map((game) => ({ id: game.id, bowlName: game.bowl_name, kickoffAt: game.kickoff_at, status: game.status, awayTeam: names.get(game.away_team_id ?? "") ?? "Team TBD", homeTeam: names.get(game.home_team_id ?? "") ?? "Team TBD" }));
}

type ChangeRow = { id: string; game_id: string; old_kickoff_at: string | null; new_kickoff_at: string | null; old_away_team_id: string | null; new_away_team_id: string | null; old_home_team_id: string | null; new_home_team_id: string | null; reason: string | null; detected_at: string };

/** Each change with its bowl's name and the old and new teams by name, so the card says what changed (owner, 2026-12-02). */
async function namedChanges(changes: ChangeRow[], games: Array<{ id: string; bowlName: string }>) {
  const teamIds = [...new Set(changes.flatMap((change) => [change.old_away_team_id, change.new_away_team_id, change.old_home_team_id, change.new_home_team_id]).filter((id): id is string => Boolean(id)))];
  const { data: teams } = teamIds.length ? await supabaseAdmin.from("bowl_pool_teams").select("id, display_name").in("id", teamIds) : { data: [] };
  const names = new Map((teams ?? []).map((team) => [team.id, team.display_name]));
  const bowls = new Map(games.map((game) => [game.id, game.bowlName]));
  const name = (id: string | null) => (id ? names.get(id) ?? "a team" : null);
  return changes.map((change) => ({
    id: change.id, game_id: change.game_id, old_kickoff_at: change.old_kickoff_at, new_kickoff_at: change.new_kickoff_at, reason: change.reason, detected_at: change.detected_at,
    bowlName: bowls.get(change.game_id) ?? null,
    oldAway: name(change.old_away_team_id), newAway: name(change.new_away_team_id), oldHome: name(change.old_home_team_id), newHome: name(change.new_home_team_id),
  }));
}

export async function GET(request: NextRequest) {
  const commissionerResult = await commissionerAccess(request);
  if (!commissionerResult.ok) return accessDenied(commissionerResult);
  try {
    const games = await seasonGames();
    const { data: changes } = await supabaseAdmin.from("bowl_pool_schedule_changes").select("id, game_id, old_kickoff_at, new_kickoff_at, old_away_team_id, new_away_team_id, old_home_team_id, new_home_team_id, reason, detected_at").is("reviewed_at", null).in("game_id", games.map((game) => game.id)).order("detected_at", { ascending: false });
    return NextResponse.json({ recordableGames: games.filter((game) => game.status === "scheduled" || game.status === "live"), exceptions: games.filter((game) => game.status === "postponed" || game.status === "cancelled" || game.status === "no_contest"), scheduleChanges: await namedChanges(changes ?? [], games) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Bowl Pool exceptions could not be loaded." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const commissionerResult = await commissionerAccess(request);
  if (!commissionerResult.ok) return accessDenied(commissionerResult);
  const commissioner = commissionerResult.player;
  const input = await readJsonObject(request);
  if (!input) return NextResponse.json({ error: "The Bowl Pool disruption record was incomplete." }, { status: 400 });
  const body = parseBowlException(input);
  if (!body) return NextResponse.json({ error: "Choose a Bowl Pool game and a valid disruption status." }, { status: 400 });
  const gameId = body.gameId;
  const status = body.status;
  if (body.status === "rescheduled" && body.changeId) {
    const { error } = await supabaseAdmin.from("bowl_pool_schedule_changes").update({ reviewed_at: new Date().toISOString() }).eq("id", body.changeId).eq("game_id", gameId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ message: "Schedule change marked reviewed." });
  }
  if (body.status === "rescheduled") {
    if (!body.kickoffAt || !Number.isFinite(Date.parse(body.kickoffAt))) return NextResponse.json({ error: "A valid future kickoff is required to reschedule a Bowl game." }, { status: 400 });
    const { error } = await supabaseAdmin.rpc("reschedule_bowl_game", { target_game_id: gameId, new_kickoff_at: new Date(body.kickoffAt).toISOString(), actor_player_id: commissioner.id });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    // The game is already rescheduled and its picks kept; the old reminders must go, and give up their keys, so the sweep queues fresh ones for the new time.
    try { await cancelQueuedBowlReminders(gameId); } catch { return NextResponse.json({ error: "The game was rescheduled and its picks kept, but its old reminders could not be cleared. Open the Bowl health check." }, { status: 500 }); }
    return NextResponse.json({ message: "Bowl Pool game rescheduled. Its picks were preserved and reminders will be rebuilt." });
  }
  const { data, error } = await supabaseAdmin.rpc("record_bowl_game_disruption", { target_game_id: gameId, disruption_status: status, actor_player_id: commissioner.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const voided = Number(data?.[0]?.picks_voided ?? 0);
  return NextResponse.json({ message: `${body.status === "no_contest" ? "No contest" : body.status === "cancelled" ? "Cancellation" : "Postponement"} recorded. ${voided} Bowl Pool pick${voided === 1 ? "" : "s"} voided.` });
}
