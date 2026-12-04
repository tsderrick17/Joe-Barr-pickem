import { HEALTH_CDN_SECONDS } from "@/lib/health-cache";
import { checkWeekHandoff } from "@/lib/pool-integrity-probes";
import { poolIntegrityResponse } from "@/lib/pool-integrity-route";

export const dynamic = "force-dynamic";
// A probe stops itself after 20 seconds (health-probe-limit.ts); this is the backstop if anything still hangs.
export const maxDuration = 25;
export const revalidate = 0;

export async function GET() {
  return poolIntegrityResponse("Pool integrity check (week-handoff)", HEALTH_CDN_SECONDS.weekHandoff, checkWeekHandoff);
}
