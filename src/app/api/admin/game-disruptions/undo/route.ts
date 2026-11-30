import { NextRequest, NextResponse } from "next/server";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";
import { readJsonObject } from "@/lib/request-validation";
import { supabaseAdmin } from "@/lib/supabase-admin";

/**
 * Undo a recorded postponement, cancellation or no contest (by the autopilot or by hand) while its week is still open: the game goes back on the
 * schedule and every pick it voided is pending again (database function undo_game_disruption, audited). With `kind: "move"`, undo the
 * autopilot's move of a postponed game into a later week (undo_game_move): back to its old week, postponed, its voided picks pending again.
 */
export async function POST(request: NextRequest) {
  const access = await commissionerAccess(request);
  if (!access.ok) return accessDenied(access);
  const input = await readJsonObject(request);
  const gameId = typeof input?.gameId === "string" ? input.gameId : "";
  if (!/^[0-9a-f-]{36}$/i.test(gameId)) return NextResponse.json({ error: "Choose a game to undo." }, { status: 400 });
  if (input?.kind === "move") {
    const moved = await supabaseAdmin.rpc("undo_game_move", { target_game_id: gameId, actor_player_id: access.player.id });
    if (moved.error) return NextResponse.json({ error: moved.error.message }, { status: 400 });
    const back = moved.data?.[0];
    return NextResponse.json({ message: `Moved back and postponed again. ${back?.ats_restored ?? 0} Pick'em and ${back?.survivor_restored ?? 0} Survivor pick${(back?.survivor_restored ?? 0) === 1 ? "" : "s"} restored.` });
  }
  const { data, error } = await supabaseAdmin.rpc("undo_game_disruption", { target_game_id: gameId, actor_player_id: access.player.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const result = data?.[0];
  return NextResponse.json({ message: `Undone. ${result?.ats_restored ?? 0} Pick'em and ${result?.survivor_restored ?? 0} Survivor pick${(result?.survivor_restored ?? 0) === 1 ? "" : "s"} restored.` });
}
