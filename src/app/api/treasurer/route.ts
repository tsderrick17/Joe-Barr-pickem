import { NextRequest, NextResponse } from "next/server";
import { authenticateActivePlayer } from "@/lib/authenticate-active-player";
import { accessDenied } from "@/lib/access-response";
import { readJsonObject } from "@/lib/request-validation";
import { currentSeasonYear } from "@/lib/season";
import { supabaseAdmin } from "@/lib/supabase-admin";

const POOLS = ["pickem", "survivor", "bowl"] as const;
type Pool = (typeof POOLS)[number];

/** The Treasurer's book is for the pool's treasurer and the Commissioner only. */
async function treasurerAccess(request: NextRequest) {
  const access = await authenticateActivePlayer(request, { profile: "named" });
  if (!access.ok) return { denied: accessDenied(access) } as const;
  if (!access.player.is_commissioner && !access.player.is_treasurer) {
    return { denied: NextResponse.json({ error: "The Treasurer's page is for the treasurer." }, { status: 403 }) } as const;
  }
  return { player: access.player } as const;
}

const unreadable = () => NextResponse.json({ error: "The Treasurer's book could not be read. Please try again." }, { status: 503 });

export async function GET(request: NextRequest) {
  const access = await treasurerAccess(request);
  if ("denied" in access) return access.denied;
  const year = currentSeasonYear();
  const [players, payments, payouts, bowlSeason] = await Promise.all([
    supabaseAdmin.from("players").select("id, first_name").eq("active", true).order("first_name"),
    supabaseAdmin.from("treasurer_payments").select("player_id, pool").eq("season_year", year),
    supabaseAdmin.from("treasurer_payouts").select("pool").eq("season_year", year),
    supabaseAdmin.from("bowl_pool_seasons").select("id").eq("season_year", year).maybeSingle(),
  ]);
  if (players.error || payments.error || payouts.error || bowlSeason.error) return unreadable();
  const entries = bowlSeason.data
    ? await supabaseAdmin.from("bowl_pool_entries").select("player_id, status").eq("season_id", bowlSeason.data.id)
    : { data: [], error: null };
  if (entries.error) return unreadable();
  const inBowl = new Set((entries.data ?? []).filter((entry) => entry.status === "active" || entry.status === "complete").map((entry) => entry.player_id));
  const paid = new Set((payments.data ?? []).map((row) => `${row.player_id}:${row.pool}`));
  const out = new Set((payouts.data ?? []).map((row) => row.pool));
  return NextResponse.json({
    book: (players.data ?? []).map((player) => ({
      id: player.id,
      name: player.first_name,
      paid: Object.fromEntries(POOLS.map((pool) => [pool, pool === "bowl" && !inBowl.has(player.id) ? null : paid.has(`${player.id}:${pool}`)])),
    })),
    paidOut: Object.fromEntries(POOLS.map((pool) => [pool, out.has(pool)])),
  });
}

/** Ticks or unticks one box: a player's paid box, or (with no player) a pool's paid-out switch. */
export async function POST(request: NextRequest) {
  const access = await treasurerAccess(request);
  if ("denied" in access) return access.denied;
  const body = await readJsonObject(request).catch(() => null) as { playerId?: unknown; pool?: unknown; ticked?: unknown } | null;
  const pool = POOLS.find((candidate) => candidate === body?.pool) as Pool | undefined;
  const playerId = typeof body?.playerId === "string" ? body.playerId : null;
  if (!body || !pool || typeof body.ticked !== "boolean" || (body.playerId !== undefined && !playerId)) {
    return NextResponse.json({ error: "That tick was incomplete." }, { status: 400 });
  }
  const year = currentSeasonYear();
  const marked = { season_year: year, pool, marked_by: access.player.id };
  const { error } = playerId
    ? body.ticked
      ? await supabaseAdmin.from("treasurer_payments").upsert({ ...marked, player_id: playerId })
      : await supabaseAdmin.from("treasurer_payments").delete().eq("season_year", year).eq("player_id", playerId).eq("pool", pool)
    : body.ticked
      ? await supabaseAdmin.from("treasurer_payouts").upsert(marked)
      : await supabaseAdmin.from("treasurer_payouts").delete().eq("season_year", year).eq("pool", pool);
  if (error) return NextResponse.json({ error: "That tick could not be saved. Please try again." }, { status: 500 });
  // Every tick and untick is kept, with who made it.
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    actor_player_id: access.player.id,
    action: playerId ? "treasurer_payment_marked" : "treasurer_payout_marked",
    entity_type: playerId ? "player" : "pool",
    entity_id: playerId,
    details: { season_year: year, pool, ticked: body.ticked },
  });
  if (auditError) console.error("Treasurer tick was saved but not written to the history.", { code: auditError.code });
  return NextResponse.json({ saved: true });
}
