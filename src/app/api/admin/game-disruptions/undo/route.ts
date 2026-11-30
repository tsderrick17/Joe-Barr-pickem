import { NextRequest, NextResponse } from "next/server";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";
import { readJsonObject } from "@/lib/request-validation";
import { supabaseAdmin } from "@/lib/supabase-admin";

/**
 * Undo a recorded postponement, cancellation or no contest (by the autopilot or by hand) while its week is still open: the game goes back on the
 * schedule and every pick it voided is pending again (database function undo_game_disruption, audited).
 */
export async function POST(request: NextRequest) {
  const access = await commissionerAccess(request);
  if (!access.ok) return accessDenied(access);
  const input = await readJsonObject(request);
  const gameId = typeof input?.gameId === "string" ? input.gameId : "";
  if (!/^[0-9a-f-]{36}$/i.test(gameId)) return NextResponse.json({ error: "Choose a game to undo." }, { status: 400 });
  const { data, error } = await supabaseAdmin.rpc("undo_game_disruption", { target_game_id: gameId, actor_player_id: access.player.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const result = data?.[0];
  return NextResponse.json({ message: `Undone. ${result?.ats_restored ?? 0} Pick'em and ${result?.survivor_restored ?? 0} Survivor pick${(result?.survivor_restored ?? 0) === 1 ? "" : "s"} restored.` });
}
