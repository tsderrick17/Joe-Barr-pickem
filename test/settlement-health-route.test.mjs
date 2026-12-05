import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The settlement health check, run for real against a scripted database: it looks only at games that kicked off more
// than six hours ago and are still not settled, and a monitor only ever sees "ok" or "unavailable", never cached.
const fixture = globalThis.settlementHealth = { database: null, warnings: [] };
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/supabase-admin") return shim("export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.settlementHealth.database[name](...args) });");
    if (specifier === "@/lib/operational-warnings") return shim("export const noteOperationalWarning = async (...args) => { globalThis.settlementHealth.warnings.push(args); };");
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { GET } = await import("../src/app/api/health/settlement/route.ts");

const NOW = new Date("2026-11-08T23:00:00Z");
async function check(answer) {
  fixture.warnings = [];
  fixture.database = recordingDatabase(() => answer);
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const quiet = mock.method(console, "error", () => undefined);
  try {
    const response = await GET();
    return { status: response.status, cache: response.headers.get("cache-control"), body: await response.json(), calls: fixture.database.queries[0]?.calls ?? [] };
  } finally { mock.timers.reset(); quiet.mock.restore(); }
}

test("the check reads only games past the six-hour grace that are still not final, postponed, cancelled or no contest", async () => {
  const { status, calls } = await check({ data: [], error: null });
  assert.equal(status, 200);
  assert.deepEqual(calls.find(([name]) => name === "lte")[1], ["kickoff_at", "2026-11-08T17:00:00.000Z"], "kicked off six hours or more ago");
  assert.deepEqual(calls.find(([name]) => name === "not")[1], ["status", "in", "(final,postponed,cancelled,no_contest)"]);
});

test("all settled: ok, and a monitor may cache it", async () => {
  const { status, body, cache } = await check({ data: [], error: null });
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(body).sort(), ["checkedAt", "status"]);
  assert.equal(body.status, "ok");
  assert.equal(cache, "public, max-age=0, s-maxage=3600", "a monitor may reuse a healthy answer for an hour");
});

test("a game still unsettled past the grace: unavailable, never cached, and nothing about which game", async () => {
  const { status, body, cache } = await check({ data: [{ id: "g1", kickoff_at: "2026-11-08T13:00:00Z", status: "in_progress" }], error: null });
  assert.equal(status, 503);
  assert.deepEqual(body, { status: "unavailable", checkedAt: NOW.toISOString() });
  assert.match(cache, /no-store/);
});

test("a failed read: unavailable, never cached, no error text, and the reason is kept for the Commissioner", async () => {
  const { status, body, cache } = await check({ data: null, error: { message: "permission denied for table games" } });
  assert.equal(status, 503);
  assert.deepEqual(body, { status: "unavailable", checkedAt: NOW.toISOString() });
  assert.match(cache, /no-store/);
  assert.equal(fixture.warnings.length, 1);
  assert.match(fixture.warnings[0][1], /could not be completed/);
});
