import { NextResponse } from "next/server";
import { assessAutomationWorkerHeartbeat } from "@/lib/automation-heartbeat";
import { HEALTH_CDN_SECONDS, healthProbeCacheControl } from "@/lib/health-cache";
import { isOffSeason } from "@/lib/health-cache-season";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { noteProbeFailure, withinProbeLimit } from "@/lib/health-probe-limit";

export const dynamic = "force-dynamic";
// A probe stops itself after 20 seconds (health-probe-limit.ts); this is the backstop if anything still hangs.
export const maxDuration = 25;
export const revalidate = 0;
const OFF_SEASON_MAX_AGE_MINUTES = 75;

/**
 * Public, opaque heartbeat for an external monitor. A 200 proves the database
 * watchdog worker has checked in recently; a 503 means the worker itself has
 * stopped or failed. Heavy diagnostic failures do not poison this liveness
 * signal. No run details, credentials, or operational state are exposed.
 */
export async function GET() {
  const checkedAt = new Date();
  try {
    const { data, error } = await withinProbeLimit("Health check (automation heartbeat)", async () => supabaseAdmin
      .from("automation_worker_heartbeats")
      .select("last_succeeded_at,last_failed_at")
      .eq("job_name", "watchdog")
      .maybeSingle());
    if (error) throw error;

    // The watchdog runs hourly in the off-season (migration 20261211010000), so its heartbeat may be 75 minutes old then, not 35.
    const heartbeat = assessAutomationWorkerHeartbeat(data, checkedAt, (await isOffSeason(checkedAt)) ? OFF_SEASON_MAX_AGE_MINUTES : undefined);
    return NextResponse.json(
      heartbeat.healthy
        ? { status: "ok", checkedAt: checkedAt.toISOString(), heartbeat: "current", ageSeconds: heartbeat.ageSeconds }
        : { status: "unavailable", checkedAt: checkedAt.toISOString() },
      {
        status: heartbeat.healthy ? 200 : 503,
        headers: { "Cache-Control": healthProbeCacheControl(heartbeat.healthy, HEALTH_CDN_SECONDS.automation) },
      },
    );
  } catch (error) {
    console.error("Automation heartbeat could not be completed.", {
      name: error instanceof Error ? error.name : "UnknownError",
      message: error instanceof Error ? error.message : String(error),
    });
    await noteProbeFailure("Health check (automation heartbeat)", error);
    return NextResponse.json(
      { status: "unavailable", checkedAt: checkedAt.toISOString() },
      { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}

