import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";

// The encrypted-backup health check, run for real with GitHub replaced by a recorder: it reads the backup workflow's
// latest run, a bad or missing token falls back to an anonymous read instead of a false outage, and a monitor only ever
// sees "ok" or "unavailable".
const fixture = globalThis.backupHealth = { warnings: [] };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/operational-warnings") return { url: `data:text/javascript,${encodeURIComponent("export const noteOperationalWarning = async (...args) => { globalThis.backupHealth.warnings.push(args); };")}`, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { GET } = await import("../src/app/api/health/backup/route.ts");

const NOW = new Date("2026-09-21T17:00:00Z");
const FRESH = { workflow_runs: [{ status: "completed", conclusion: "success", updated_at: "2026-09-21T13:30:00Z" }] };
const answer = (status, body = FRESH) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

async function check({ token, replies }) {
  fixture.warnings = [];
  const requests = [];
  if (token === undefined) delete process.env.GITHUB_USAGE_TOKEN; else process.env.GITHUB_USAGE_TOKEN = token;
  const queue = [...replies];
  mock.method(globalThis, "fetch", async (url, init) => { requests.push({ url: String(url), authorization: init.headers.Authorization ?? null }); return queue.shift(); });
  mock.method(console, "error", () => undefined);
  mock.timers.enable({ apis: ["Date"], now: NOW });
  try {
    const response = await GET();
    return { status: response.status, body: await response.json(), requests, cache: response.headers.get("cache-control") };
  } finally { mock.timers.reset(); mock.restoreAll(); delete process.env.GITHUB_USAGE_TOKEN; }
}

test("a recent successful backup run: ok, read from the backup workflow with the token", async () => {
  const { status, body, requests, cache } = await check({ token: "token-1", replies: [answer(200)] });
  assert.equal(status, 200);
  assert.equal(cache, "public, max-age=0, s-maxage=21600", "a monitor may reuse a healthy answer for six hours");
  assert.deepEqual(body, { status: "ok", checkedAt: NOW.toISOString() }, "nothing about the run or the token");
  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes("/actions/workflows/database-backup.yml/runs"));
  assert.equal(requests[0].authorization, "Bearer token-1");
});

test("an expired or revoked token falls back to an anonymous read, never a false outage", async () => {
  for (const refused of [401, 403]) {
    const { status, requests } = await check({ token: "expired", replies: [answer(refused, {}), answer(200)] });
    assert.equal(status, 200, `${refused}`);
    assert.deepEqual(requests.map((request) => request.authorization), ["Bearer expired", null]);
  }
});

test("no token at all reads anonymously", async () => {
  const { status, requests } = await check({ token: undefined, replies: [answer(200)] });
  assert.equal(status, 200);
  assert.deepEqual(requests.map((request) => request.authorization), [null]);
});

test("a failed or stale backup, or GitHub down: unavailable with nothing more said", async () => {
  const failed = await check({ token: "t", replies: [answer(200, { workflow_runs: [{ status: "completed", conclusion: "failure", updated_at: "2026-09-21T13:30:00Z" }] })] });
  assert.equal(failed.status, 503);
  assert.deepEqual(failed.body, { status: "unavailable", checkedAt: NOW.toISOString() });
  const stale = await check({ token: "t", replies: [answer(200, { workflow_runs: [{ status: "completed", conclusion: "success", updated_at: "2026-09-18T13:30:00Z" }] })] });
  assert.equal(stale.status, 503);
  const down = await check({ token: undefined, replies: [answer(500, {})] });
  assert.equal(down.status, 503);
  assert.deepEqual(down.body, { status: "unavailable", checkedAt: NOW.toISOString() });
  assert.equal(fixture.warnings.length, 1, "the reason is kept for the Commissioner");
  const anonymousRefused = await check({ token: undefined, replies: [answer(403, {}), answer(200)] });
  assert.equal(anonymousRefused.status, 503, "with no token there is nothing to fall back from");
  assert.equal(anonymousRefused.requests.length, 1);
});
