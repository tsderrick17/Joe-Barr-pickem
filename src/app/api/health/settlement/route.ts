import { NextResponse } from "next/server";
import { HEALTH_CDN_SECONDS, healthProbeCacheControl } from "@/lib/health-cache";
import { seasonalCdnSeconds } from "@/lib/health-cache-season";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { noteProbeFailure, withinProbeLimit } from "@/lib/health-probe-limit";

export const dynamic = "force-dynamic";
// A probe stops itself after 20 seconds (health-probe-limit.ts); this is the backstop if anything still hangs.
export const maxDuration = 25;
export const revalidate = 0;

// The score worker begins at 2h50m after kickoff. Six hours gives it a
// bounded cushion without hiding a genuinely stalled settlement.
const SETTLEMENT_GRACE_MS = 6 * 60 * 60 * 1000;
const SETTLED_STATUSES = ["final", "postponed", "cancelled", "no_contest"];

export async function GET() {
  const checkedAt = new Date();
  try {
    const cutoff = new Date(checkedAt.getTime() - SETTLEMENT_GRACE_MS).toISOString();
    const { data: games, error } = await withinProbeLimit("Health check (settlement)", async () => supabaseAdmin.from("games").select("id, kickoff_at, status").lte("kickoff_at", cutoff).not("status", "in", `(${SETTLED_STATUSES.join(",")})`));
    if (error) throw error;
    if ((games ?? []).length > 0) return NextResponse.json({ status: "unavailable", checkedAt: checkedAt.toISOString() }, { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } });
    return NextResponse.json({ status: "ok", checkedAt: checkedAt.toISOString() }, { headers: { "Cache-Control": healthProbeCacheControl(true, await seasonalCdnSeconds(HEALTH_CDN_SECONDS.settlement, checkedAt)) } });
  } catch (error) {
    console.error("Settlement freshness check could not be completed.", { name: error instanceof Error ? error.name : "UnknownError", message: error instanceof Error ? error.message : String(error) });
    await noteProbeFailure("Health check (settlement)", error);
    return NextResponse.json({ status: "unavailable", checkedAt: checkedAt.toISOString() }, { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } });
  }
}
