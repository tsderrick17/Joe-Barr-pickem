import { NextResponse } from "next/server";
import { checkCriticalWorkerHealth, type CriticalWorkerName } from "@/lib/critical-worker-health";
import { criticalWorkerCdnSeconds, healthProbeCacheControl } from "@/lib/health-cache";
import { seasonalCdnSeconds } from "@/lib/health-cache-season";
import { isProbeHealthyAfterDebounce } from "@/lib/health-probe-debounce.js";
import { noteProbeFailure, withinProbeLimit } from "@/lib/health-probe-limit";
import { supabaseAdmin } from "@/lib/supabase-admin";

const PROBE_LABELS: Record<string, string> = {
  critical_workers: "Health check (all workers)",
  critical_worker_line_locks: "Health check (line-lock workers)",
  critical_worker_scores: "Health check (score workers)",
  critical_worker_reminders: "Health check (reminder workers)",
};

export async function respondToCriticalWorkerHealth(probeName: string, worker?: CriticalWorkerName) {
  const checkedAt = new Date();
  const label = PROBE_LABELS[probeName] ?? `Health check (${probeName})`;
  try {
    return await withinProbeLimit(label, () => answer(probeName, checkedAt, worker));
  } catch (error) {
    console.error("Critical worker heartbeat could not be completed.", {
      probeName,
      name: error instanceof Error ? error.name : "UnknownError",
      message: error instanceof Error ? error.message : String(error),
    });
    await noteProbeFailure(label, error);
    return NextResponse.json(
      { status: "unavailable", checkedAt: checkedAt.toISOString() },
      { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}

/** The probe's own work: the workers' state, through the ten-minute debounce kept in health_probe_states. */
async function answer(probeName: string, checkedAt: Date, worker?: CriticalWorkerName) {
  const result = await checkCriticalWorkerHealth(checkedAt, worker);
  const { data: priorState, error: stateError } = await supabaseAdmin
    .from("health_probe_states")
    .select("unhealthy_since")
    .eq("probe_name", probeName)
    .maybeSingle();
  if (stateError) throw stateError;

  const unhealthySince = result.healthy ? null : priorState?.unhealthy_since ?? checkedAt.toISOString();
  const { error: saveStateError } = await supabaseAdmin
    .from("health_probe_states")
    .upsert({
      probe_name: probeName,
      unhealthy_since: unhealthySince,
      last_checked_at: checkedAt.toISOString(),
      updated_at: checkedAt.toISOString(),
    }, { onConflict: "probe_name" });
  if (saveStateError) throw saveStateError;

  const debouncedHealthy = isProbeHealthyAfterDebounce({ healthy: result.healthy, unhealthySince }, checkedAt);
  if (!debouncedHealthy) {
    console.error("A critical automation worker heartbeat is unavailable.", {
      probeName,
      problems: result.problems,
    });
  }
  return NextResponse.json(
    { status: debouncedHealthy ? "ok" : "unavailable", checkedAt: checkedAt.toISOString() },
    { status: debouncedHealthy ? 200 : 503, headers: { "Cache-Control": healthProbeCacheControl(debouncedHealthy, debouncedHealthy ? await seasonalCdnSeconds(criticalWorkerCdnSeconds(worker)) : 0) } },
  );
}
