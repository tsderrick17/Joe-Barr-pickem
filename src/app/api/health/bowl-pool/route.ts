import { NextResponse } from "next/server";
import { checkBowlPoolHealth } from "@/lib/bowl-pool-health";
import { HEALTH_CDN_SECONDS, healthProbeCacheControl } from "@/lib/health-cache";
import { noteProbeFailure, withinProbeLimit } from "@/lib/health-probe-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A probe stops itself after 20 seconds (health-probe-limit.ts); this is the backstop if anything still hangs.
export const maxDuration = 25;

export async function GET() {
  try {
    const health = await withinProbeLimit("Health check (Bowl Pool)", checkBowlPoolHealth);
    return NextResponse.json({ status: health.healthy ? "ok" : "unavailable" }, {
      status: health.healthy ? 200 : 503,
      headers: { "Cache-Control": healthProbeCacheControl(health.healthy, HEALTH_CDN_SECONDS.bowlPool) },
    });
  } catch (error) {
    await noteProbeFailure("Health check (Bowl Pool)", error);
    return NextResponse.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } });
  }
}
