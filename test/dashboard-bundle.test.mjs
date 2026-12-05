import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

// The grading dashboard and the operations map read the watchdog's status without pulling in the watchdog run, the
// reminder worker or the image renderer (each would make their functions far bigger). Loading each route records every
// module it pulls in, all the way down (a module loaded once is not loaded again, so the import graph is kept and walked).
const imports = new Map();
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    const resolved = nextResolve(specifier, context);
    if (context.parentURL) imports.set(context.parentURL, [...(imports.get(context.parentURL) ?? []), resolved.url]);
    return resolved;
  },
});
function reachable(from) {
  const seen = new Set();
  const visit = (url) => { if (seen.has(url)) return; seen.add(url); for (const next of imports.get(url) ?? []) visit(next); };
  visit(from);
  return [...seen];
}
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
process.env.SUPABASE_SECRET_KEY = "fixture-secret-key";

const HEAVY = [/\/src\/lib\/automation-watchdog\.ts$/, /\/src\/lib\/reminder-worker/, /\/src\/lib\/email-reminders/, /\/src\/lib\/email-artwork/, /\/node_modules\/sharp\//];
for (const route of ["admin/grading-dashboard", "admin/operations-map"]) {
  test(`${route} reads the watchdog status and loads none of the heavy workers`, async () => {
    const url = new URL(`../src/app/api/${route}/route.ts`, import.meta.url).href;
    await import(url);
    const loaded = reachable(url);
    assert.ok(loaded.some((item) => item.endsWith("/src/lib/watchdog-status.ts")), "the watchdog status is read");
    assert.deepEqual(loaded.filter((item) => HEAVY.some((pattern) => pattern.test(item))), []);
  });
}

// The five-minute reminder delivery only sends what is already scheduled: the jobs that make future schedules run in the slower
// maintain-reminders job (reminder-schedule-maintenance.test.mjs), so none of them is even loaded by delivery.
test("cron/send-reminders loads the reminder worker and none of the schedule makers", async () => {
  const url = new URL("../src/app/api/cron/send-reminders/route.ts", import.meta.url).href;
  await import(url);
  const loaded = reachable(url);
  assert.ok(loaded.some((item) => item.endsWith("/src/lib/reminder-worker.ts")), "the worker is loaded");
  assert.deepEqual(loaded.filter((item) => /\/src\/lib\/automatic-(email-plan|weekly-recap|bowl-pool-emails)\.ts$/.test(item)), []);
});

test("cron/maintain-reminders does load the schedule makers, so the check above is looking for the right files", async () => {
  const url = new URL("../src/app/api/cron/maintain-reminders/route.ts", import.meta.url).href;
  await import(url);
  const loaded = reachable(url);
  for (const name of ["email-plan", "weekly-recap", "bowl-pool-emails"]) assert.ok(loaded.some((item) => item.endsWith(`/src/lib/automatic-${name}.ts`)), name);
});

// A player's save never waits on pool-wide upkeep: the picks and Survivor routes do not even load the jobs that void disrupted picks or
// eliminate Survivor entries with no pick (the database voids only the saving player's own disrupted picks, in the save itself).
for (const route of ["picks", "survivor"]) {
  test(`${route} route saves without loading the pool-wide upkeep jobs`, async () => {
    const url = new URL(`../src/app/api/${route}/route.ts`, import.meta.url).href;
    await import(url);
    const loaded = reachable(url);
    assert.deepEqual(loaded.filter((item) => /\/src\/lib\/(void-disrupted-picks|eliminate-survivor-no-picks)\.ts$/.test(item)), []);
  });
}

test("the Commissioner reminders route only reads: hand-scheduled messages are no longer accepted", async () => {
  const route = await import("../src/app/api/admin/reminders/route.ts");
  assert.equal(typeof route.GET, "function");
  assert.equal(route.POST, undefined);
});

test("the score worker does load both upkeep jobs, so the check above is looking for the right files", async () => {
  const url = new URL("../src/app/api/cron/sync-scores/route.ts", import.meta.url).href;
  await import(url);
  const loaded = reachable(url);
  for (const name of ["void-disrupted-picks", "eliminate-survivor-no-picks"]) assert.ok(loaded.some((item) => item.endsWith(`/src/lib/${name}.ts`)), name);
});
