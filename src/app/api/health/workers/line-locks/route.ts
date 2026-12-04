import { respondToCriticalWorkerHealth } from "@/lib/critical-worker-health-route";

export const dynamic = "force-dynamic";
// A probe stops itself after 20 seconds (health-probe-limit.ts); this is the backstop if anything still hangs.
export const maxDuration = 25;
export const revalidate = 0;

export async function GET() {
  return respondToCriticalWorkerHealth("critical_worker_line_locks", "line_locks");
}
