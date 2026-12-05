import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import test from "node:test";

// Every scheduled route and every Commissioner recovery control, run for real with the lease, the season gate and the Commissioner check replaced by
// recorders: a scheduled route does nothing without the automation secret, and every one of them runs its work only through the shared lease, so a
// manual run can never overlap a scheduled one. The lease here never runs the work, so no worker touches anything.
const fixture = globalThis.routeGuards = { leases: [], commissioner: false };
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/automation-execution-lease") return shim(`export class AutomationAlreadyRunningError extends Error {};
export const runWithAutomationLease = async (job) => { globalThis.routeGuards.leases.push(job); return { dueGames: 0, lockedGames: 0, outcome: "already_complete" }; };`);
    if (specifier === "@/lib/off-season-gate") return shim("export const skipOutsideSeason = async () => null;");
    if (specifier === "@/lib/require-commissioner") return shim(`export const commissionerAccess = async () => (globalThis.routeGuards.commissioner ? { ok: true, player: { id: "boss", is_commissioner: true } } : { ok: false, status: 403, code: "not_commissioner" });`);
    if (specifier === "server-only") return shim("export {};");
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    return nextResolve(specifier, context);
  },
});
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: "https://fixture.invalid", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fixture-publishable-key", SUPABASE_SECRET_KEY: "fixture-secret-key", ODDS_API_KEY: "fixture-odds-key" });
const { NextRequest } = await import("next/server.js");
const SECRET = "fixture-cron-secret";
const post = (handler, authorization) => handler(new NextRequest("https://pickem.invalid/api/x", { method: "POST", headers: authorization ? { authorization } : {} }));
const quietly = async (work) => { const error = console.error; console.error = () => undefined; try { return await work(); } finally { console.error = error; } };

const CRON_JOBS = { "bootstrap-season": "season_bootstrap", "lock-lines": "line_locks", "maintain-reminders": "reminder_schedule", "send-reminders": "reminders", "sync-bowl-scores": "bowl_scores", "sync-scores": "scores", watchdog: "watchdog" };
const CRON = Object.keys(CRON_JOBS);
test("the scheduled routes are the seven the pool runs", async () => {
  const folders = (await readdir(new URL("../src/app/api/cron/", import.meta.url), { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  assert.deepEqual(folders.sort(), CRON);
});

for (const name of CRON) {
  test(`cron/${name} does nothing without the automation secret, and runs its work under the lease with it`, async () => {
    const { POST } = await import(`../src/app/api/cron/${name}/route.ts`);
    process.env.CRON_SECRET = SECRET;
    for (const authorization of [null, "Bearer wrong", SECRET, `Basic ${SECRET}`]) {
      fixture.leases = [];
      const response = await post(POST, authorization);
      assert.equal(response.status, 401, `${authorization}`);
      assert.deepEqual(fixture.leases, [], `no work for ${authorization}`);
    }
    delete process.env.CRON_SECRET;
    fixture.leases = [];
    for (const authorization of [null, "Bearer undefined", "Bearer "]) assert.equal((await post(POST, authorization)).status, 500, "an unset secret is a configuration error, never an open door");
    assert.deepEqual(fixture.leases, []);

    process.env.CRON_SECRET = SECRET;
    await quietly(() => post(POST, `Bearer ${SECRET}`));
    assert.deepEqual(fixture.leases, [CRON_JOBS[name]], "one run, under its own job's lease");
    delete process.env.CRON_SECRET;
  });
}

const RECOVERY = { "import-full-schedule": "season_bootstrap", "import-games": "schedule_refresh", "season-bootstrap-status": "season_bootstrap", watchdog: "watchdog" };
for (const [name, job] of Object.entries(RECOVERY)) {
  test(`the Commissioner's ${name} control runs only for the Commissioner, and under the same lease as its scheduled job`, async () => {
    const { POST } = await import(`../src/app/api/admin/${name}/route.ts`);
    fixture.commissioner = false; fixture.leases = [];
    const refused = await post(POST, "Bearer player-session");
    assert.equal(refused.status, 403);
    assert.deepEqual(fixture.leases, []);

    fixture.commissioner = true;
    await quietly(() => post(POST, "Bearer commissioner-session"));
    assert.deepEqual(fixture.leases, [job]);
    fixture.commissioner = false;
  });
}
