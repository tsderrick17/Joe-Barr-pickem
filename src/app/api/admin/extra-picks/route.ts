import { NextRequest, NextResponse } from "next/server";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";
import { idValue, integerValue, readJsonObject, textValue } from "@/lib/request-validation";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { currentSeasonYear } from "@/lib/season";

/**
 * Commissioner-only: extra picks, the way to make something right (owner, 2026-11-29: a game was abandoned on a Monday night, and the
 * player who had picked it was let pick three games the following week). One player, one regular-season week, 1 to 3 more picks than the
 * week allows; the extras are optional and graded like any pick. The database functions do the work, atomically, and audit it.
 *
 *   GET ?playerId=   this season's regular weeks that are not complete (or that already carry extras), with what this player has been given
 *   POST             { playerId, weekId, extra, reason }   give (or change) a player's extra picks for a week
 *   DELETE           { playerId, weekId }                  take them back, while the player has not used them
 */
const UNREACHABLE = "Extra picks could not be reached right now. Nothing changed; please try again.";

/** The database's own plain-spoken refusals (raised by the functions themselves) pass through; anything else is not for the screen. */
const refusal = (error: { code?: string; message?: string }) => (error.code === "P0001" && error.message ? error.message : null);

export async function GET(request: NextRequest) {
  const commissionerResult = await commissionerAccess(request);
  if (!commissionerResult.ok) return accessDenied(commissionerResult);
  const playerId = idValue(new URL(request.url).searchParams.get("playerId"));
  if (!playerId) return NextResponse.json({ error: "Choose the player first." }, { status: 400 });

  const { data: season, error: seasonError } = await supabaseAdmin.from("seasons").select("id").eq("year", currentSeasonYear()).maybeSingle();
  if (seasonError) return NextResponse.json({ error: UNREACHABLE }, { status: 503 });
  if (!season) return NextResponse.json({ weeks: [], grants: [] });
  const { data: periods, error: periodsError } = await supabaseAdmin.from("scoring_periods")
    .select("id, display_name, display_order, status, period_type, max_picks").eq("season_id", season.id).eq("period_type", "regular").order("display_order");
  if (periodsError) return NextResponse.json({ error: UNREACHABLE }, { status: 503 });
  const periodIds = (periods ?? []).map((period) => period.id);
  const [allowances, picks] = await Promise.all([
    supabaseAdmin.from("pick_allowances").select("scoring_period_id, extra_picks, reason, created_at").eq("player_id", playerId).in("scoring_period_id", periodIds),
    supabaseAdmin.from("picks").select("scoring_period_id").eq("player_id", playerId).in("scoring_period_id", periodIds).neq("result", "void"),
  ]);
  if (allowances.error || picks.error) return NextResponse.json({ error: UNREACHABLE }, { status: 503 });

  const made = new Map<string, number>();
  for (const pick of picks.data ?? []) made.set(pick.scoring_period_id, (made.get(pick.scoring_period_id) ?? 0) + 1);
  const given = new Map((allowances.data ?? []).map((row) => [row.scoring_period_id, row]));
  const weeks = (periods ?? []).filter((period) => period.status !== "complete" || given.has(period.id)).map((period) => ({
    id: period.id,
    name: period.display_name,
    status: period.status,
    open: period.status !== "complete",
    picksMade: made.get(period.id) ?? 0,
    limit: period.max_picks,
    extra: given.get(period.id)?.extra_picks ?? 0,
    reason: given.get(period.id)?.reason ?? null,
    // Taking them back is possible while the player has not gone past the week's own limit.
    canTakeBack: period.status !== "complete" && given.has(period.id) && (made.get(period.id) ?? 0) <= period.max_picks,
  }));
  return NextResponse.json({ weeks });
}

export async function POST(request: NextRequest) {
  const commissionerResult = await commissionerAccess(request);
  if (!commissionerResult.ok) return accessDenied(commissionerResult);

  const input = await readJsonObject(request);
  const playerId = idValue(input?.playerId);
  const weekId = idValue(input?.weekId);
  const extra = integerValue(input?.extra, 1, 3);
  const reason = textValue(input?.reason, 200)?.trim() ?? "";
  if (!playerId || !weekId) return NextResponse.json({ error: "Choose the player and the week." }, { status: 400 });
  if (extra === null) return NextResponse.json({ error: "Extra picks must be 1, 2 or 3." }, { status: 400 });
  if (!reason) return NextResponse.json({ error: "Say why, in a few words." }, { status: 400 });

  const { error } = await supabaseAdmin.rpc("grant_extra_picks", {
    target_player_id: playerId,
    target_scoring_period_id: weekId,
    extra_pick_count: extra,
    grant_reason: reason,
    actor_player_id: commissionerResult.player.id,
  });
  if (error) {
    const plain = refusal(error);
    return NextResponse.json({ error: plain ?? UNREACHABLE }, { status: plain ? 400 : 503 });
  }
  return NextResponse.json({ given: true });
}

export async function DELETE(request: NextRequest) {
  const commissionerResult = await commissionerAccess(request);
  if (!commissionerResult.ok) return accessDenied(commissionerResult);

  const input = await readJsonObject(request);
  const playerId = idValue(input?.playerId);
  const weekId = idValue(input?.weekId);
  if (!playerId || !weekId) return NextResponse.json({ error: "Choose the player and the week." }, { status: 400 });

  const { data, error } = await supabaseAdmin.rpc("remove_extra_picks", {
    target_player_id: playerId,
    target_scoring_period_id: weekId,
    actor_player_id: commissionerResult.player.id,
  });
  if (error) {
    const plain = refusal(error);
    return NextResponse.json({ error: plain ?? UNREACHABLE }, { status: plain ? 400 : 503 });
  }
  if (!data) return NextResponse.json({ error: "That player has no extra picks that week." }, { status: 404 });
  return NextResponse.json({ removed: true });
}
