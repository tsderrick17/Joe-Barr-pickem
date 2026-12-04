import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";

// Every uptime probe runs under one time limit: a probe answers within 20 seconds whatever it waits on, and a slow one leaves a warning.
const noted = [];
globalThis.probeLimitNoted = noted;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/operational-warnings") return { url: `data:text/javascript,${encodeURIComponent("export const noteOperationalWarning = async (...args) => { globalThis.probeLimitNoted.push(args); };")}`, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const { HEALTH_PROBE_LIMIT_MS, HealthProbeTimeout, noteProbeFailure, withinProbeLimit } = await import("../src/lib/health-probe-limit.ts");

test("the limit sits inside UptimeRobot's 30-second timeout, so the probe's own answer always arrives first", () => {
  assert.ok(HEALTH_PROBE_LIMIT_MS < 30_000);
});

test("a check that never finishes is abandoned at the limit with a timeout error naming the probe", async () => {
  noted.length = 0;
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    const running = withinProbeLimit("Health check (reminder workers)", () => new Promise(() => {}));
    const failed = assert.rejects(running, (error) => error instanceof HealthProbeTimeout && /reminder workers.*20 seconds/.test(error.message));
    mock.timers.tick(HEALTH_PROBE_LIMIT_MS);
    await failed;
  } finally { mock.timers.reset(); }
  assert.deepEqual(noted, [], "the route's own catch notes the failure, not the limit");
});

test("a quick check answers as usual and leaves nothing behind; a slow one answers too, with a warning giving its time", async () => {
  noted.length = 0;
  assert.equal(await withinProbeLimit("Health check (production)", async () => "ok"), "ok");
  assert.deepEqual(noted, []);
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    const running = withinProbeLimit("Health check (production)", () => new Promise((resolve) => setTimeout(() => resolve("late"), 6_000)));
    mock.timers.tick(6_000);
    assert.equal(await running, "late");
  } finally { mock.timers.reset(); }
  assert.deepEqual(noted, [["pool_integrity", "Health check (production) answered slowly.", { elapsedMs: 6_000 }]]);
});

test("a failed probe is noted under the Commissioner's health checks with the error's name and message", async () => {
  noted.length = 0;
  await noteProbeFailure("Health check (settlement)", new Error("connection reset"));
  assert.deepEqual(noted, [["pool_integrity", "Health check (settlement) could not be completed.", { name: "Error", message: "connection reset" }]]);
});
