import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// Only the Commissioner's "check scores now" skips the per-game cooldown; the automatic worker never does. Both routes run
// for real, through the real execution lease, with the score worker itself replaced by a recorder of what it was asked.
const fixture = globalThis.scoreRoutes = { calls: [], database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/sync-final-scores") return shim("export const syncFinalScores = async (...args) => { globalThis.scoreRoutes.calls.push(args); return { weekRollover: { action: 'none' }, providerChecked: true }; };");
    if (specifier === "@/lib/supabase-admin") return shim("export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.scoreRoutes.database[name](...args) });");
    if (specifier === "@/lib/critical-worker-heartbeat-recorder") return shim("export const recordAutomationWorkerHeartbeat = async () => undefined;");
    if (specifier === "@/lib/operational-warnings") return shim("export const noteOperationalWarning = async () => undefined;");
    if (specifier === "@/lib/off-season-gate") return shim("export const skipOutsideSeason = async () => null;");
    if (specifier === "@/lib/score-worker-schedule") return shim("export const recordNextScoreWork = async () => null;");
    if (specifier === "@/lib/require-commissioner") return shim("export const commissionerAccess = async () => ({ ok: true, player: { id: 'c1', is_commissioner: true } });");
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
process.env.CRON_SECRET = "fixture-cron-secret";
const commissioner = await import("../src/app/api/admin/sync-scores/route.ts");
const automatic = await import("../src/app/api/cron/sync-scores/route.ts");
const { NextRequest } = await import("next/server.js");

async function ask(route, headers = {}) {
  fixture.calls = [];
  fixture.database = recordingDatabase(() => ({ data: null, error: null }), { rpc: (name) => ({ data: name === "claim_automation_execution_lease" ? "lease-token" : null, error: null }) });
  const response = await route.POST(new NextRequest("http://localhost/api/sync-scores", { method: "POST", headers }));
  assert.equal(response.status, 200);
  return fixture.calls;
}
const bypassed = (calls) => calls.map((args) => args[0]?.bypassProviderCooldown === true);

test("the Commissioner's score check skips the per-game cooldown", async () => {
  assert.deepEqual(bypassed(await ask(commissioner)), [true]);
});

test("the automatic score worker always keeps the per-game cooldown", async () => {
  assert.deepEqual(bypassed(await ask(automatic, { authorization: "Bearer fixture-cron-secret" })), [false]);
});
