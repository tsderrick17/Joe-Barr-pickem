import { respondToCriticalWorkerHealth } from "@/lib/critical-worker-health-route";

export const dynamic = "force-dynamic";
// A probe stops itself after 20 seconds (health-probe-limit.ts); this is the backstop if anything still hangs.
export const maxDuration = 25;
export const revalidate = 0;

/** Public and deliberately opaque: it exposes no job names or timestamps. */
export async function GET() {
  return respondToCriticalWorkerHealth("critical_workers");
}
