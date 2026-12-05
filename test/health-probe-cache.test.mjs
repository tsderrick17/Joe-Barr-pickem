import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";

// The automation-heartbeat and Bowl Pool probes, run with their reads scripted: a healthy answer may be reused by a monitor for its own window
// (20 minutes and an hour), and an unhealthy one is never cached. (The settlement, backup, worker and pool-integrity probes check theirs in
// their own route tests.)
const fixture = globalThis.probeCache = { heartbeat: null, bowlHealthy: true };
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/supabase-admin") return shim("const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: globalThis.probeCache.heartbeat, error: null }) }; export const supabaseAdmin = { from: () => query, rpc: async () => ({ data: null, error: null }) };");
    if (specifier === "@/lib/bowl-pool-health") return shim("export const checkBowlPoolHealth = async () => ({ healthy: globalThis.probeCache.bowlHealthy });");
    if (specifier === "@/lib/operational-warnings") return shim("export const noteOperationalWarning = async () => undefined;");
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const automation = await import("../src/app/api/health/automation/route.ts");
const bowl = await import("../src/app/api/health/bowl-pool/route.ts");

test("a current watchdog heartbeat may be reused for 20 minutes; a stale one is never cached", async () => {
  fixture.heartbeat = { last_succeeded_at: new Date(Date.now() - 60_000).toISOString(), last_failed_at: null };
  const healthy = await automation.GET();
  assert.deepEqual([healthy.status, healthy.headers.get("cache-control")], [200, "public, max-age=0, s-maxage=1200"]);
  fixture.heartbeat = { last_succeeded_at: new Date(Date.now() - 6 * 3_600_000).toISOString(), last_failed_at: null };
  const stale = await automation.GET();
  assert.deepEqual([stale.status, stale.headers.get("cache-control")], [503, "no-store, max-age=0"]);
});

test("a healthy Bowl Pool may be reused for an hour; an unhealthy one is never cached", async () => {
  fixture.bowlHealthy = true;
  const healthy = await bowl.GET();
  assert.deepEqual([healthy.status, healthy.headers.get("cache-control")], [200, "public, max-age=0, s-maxage=3600"]);
  fixture.bowlHealthy = false;
  const unhealthy = await bowl.GET();
  assert.deepEqual([unhealthy.status, unhealthy.headers.get("cache-control")], [503, "no-store, max-age=0"]);
  mock.restoreAll();
});
