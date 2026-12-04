import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The public health checks and the opening-week checklist, run for real against scripted databases: what they read, and
// that a monitor only ever sees an opaque answer.
const fixture = globalThis.healthWiring = { player: null, admin: null, preflightCalls: 0, preflight: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase") return { url: "data:text/javascript,export const supabase = new Proxy({}, { get: (_, name) => (...args) => globalThis.healthWiring.player[name](...args) });", shortCircuit: true };
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.healthWiring.admin[name](...args) });", shortCircuit: true };
    if (specifier === "@/lib/launch-preflight") return { url: "data:text/javascript,export const runLaunchPreflight = async () => { globalThis.healthWiring.preflightCalls += 1; return globalThis.healthWiring.preflight(); };", shortCircuit: true };
    if (specifier === "@/lib/require-commissioner") return { url: "data:text/javascript,export const commissionerAccess = async () => ({ ok: true, player: { id: 'c1', is_commissioner: true } });", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const health = await import("../src/app/api/health/route.ts");
const automation = await import("../src/app/api/health/automation/route.ts");
const { loadOpeningWeekChecklist } = await import("../src/lib/opening-week-load.ts");
const checklistRoute = await import("../src/app/api/admin/opening-week-checklist/route.ts");

const quiet = () => mock.method(console, "error", () => undefined);
const failure = { data: null, error: { message: "permission denied for table seasons" } };

test("public health reads the database with both the player key and the server key, at the same time", async () => {
  let pending = 0;
  let together = 0;
  const reading = (answer) => recordingDatabase(async (table) => {
    assert.equal(table, "seasons");
    pending += 1; together = Math.max(together, pending);
    await new Promise((resolve) => setTimeout(resolve, 5));
    pending -= 1;
    return answer;
  });
  fixture.player = reading({ data: [{ id: "s" }], error: null });
  fixture.admin = reading({ data: [{ id: "s" }], error: null });
  const ok = await health.GET();
  assert.equal(ok.status, 200);
  assert.equal(fixture.player.queries.length, 1, "the player key is checked");
  assert.equal(fixture.admin.queries.length, 1, "the server key is checked");
  assert.equal(together, 2, "both reads are in flight together");
});

test("public health is unavailable when either key fails, and the monitor learns nothing more", async () => {
  quiet();
  for (const broken of ["player", "admin"]) {
    const answer = (side) => recordingDatabase((table) => (side === broken ? failure : (table === "seasons" ? { data: [], error: null } : { data: null, error: null })));
    fixture.player = answer("player");
    fixture.admin = answer("admin");
    const response = await health.GET();
    assert.equal(response.status, 503, broken);
    assert.deepEqual(Object.keys(await response.json()).sort(), ["checkedAt", "status"], `${broken}: no error text reaches the monitor`);
  }
  mock.restoreAll();
});

test("the automation heartbeat answers 200 for a fresh watchdog check-in and 503 otherwise, with nothing about the run", async () => {
  quiet();
  const reply = async (row, error = null) => {
    fixture.admin = recordingDatabase((table, calls) => {
      assert.equal(table, "automation_worker_heartbeats");
      assert.ok(calls.some(([name, args]) => name === "eq" && args[0] === "job_name" && args[1] === "watchdog"));
      return { data: row, error };
    });
    const response = await automation.GET();
    return { status: response.status, body: await response.json() };
  };
  const fresh = await reply({ last_succeeded_at: new Date().toISOString(), last_failed_at: null });
  assert.equal(fresh.status, 200);
  assert.deepEqual(Object.keys(fresh.body).sort(), ["ageSeconds", "checkedAt", "heartbeat", "status"]);
  const stale = await reply({ last_succeeded_at: "2020-01-01T00:00:00Z", last_failed_at: "2020-01-01T00:05:00Z" });
  assert.equal(stale.status, 503);
  assert.deepEqual(Object.keys(stale.body).sort(), ["checkedAt", "status"], "no run times");
  const broken = await reply(null, { message: "relation does not exist" });
  assert.equal(broken.status, 503);
  assert.deepEqual(Object.keys(broken.body).sort(), ["checkedAt", "status"], "no error text");
  mock.restoreAll();
});

test("the opening-week checklist runs the full live launch preflight once and reports its failures", async () => {
  const year = new Date().getUTCFullYear();
  fixture.admin = recordingDatabase((table) => {
    if (table === "seasons") return { data: { id: `season-${year}`, state: "active" }, error: null };
    if (table === "scoring_periods") return { data: [{ id: "w1", display_name: "Week 1", display_order: 1, status: "upcoming", period_type: "regular", max_picks: 2, starts_at: null }], error: null };
    return { data: [], error: null, count: 0 };
  });
  fixture.preflightCalls = 0;
  fixture.preflight = async () => ({ checks: [{ check_id: "brevo", label: "Brevo sender", passed: false }, { check_id: "cron", label: "Schedules", passed: true }] });
  const result = await loadOpeningWeekChecklist();
  assert.equal(fixture.preflightCalls, 1);
  assert.equal(result.automationAvailable, true);
  const armed = result.checks.find((check) => check.id === "automation");
  assert.equal(armed.state, "attention");
  assert.match(armed.detail, /Brevo sender/);
  assert.equal(fixture.admin.rpcCalls.length, 0, "the database-only preflight is not a substitute for the live one");

  fixture.preflight = async () => { throw new Error("Vercel API down"); };
  const unreadable = await loadOpeningWeekChecklist();
  assert.equal(unreadable.automationAvailable, false, "a preflight that cannot run is reported, not hidden");

  fixture.preflight = async () => ({ checks: [{ check_id: "cron", label: "Schedules", passed: true }] });
  const response = await checklistRoute.GET(new Request("http://localhost/api/admin/opening-week-checklist"));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.checks.find((check) => check.id === "automation").state, "ready", "the Season page shows the same checklist");
});
