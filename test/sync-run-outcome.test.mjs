import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The real run-outcome helper (finishSyncRun) with its database scripted: a refused write is tried once more, and a second refusal is logged and
// answered with false, never thrown, because the work it describes has already finished.
const fixture = globalThis.syncRunOutcome = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.syncRunOutcome.database[name](...args) });", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { finishSyncRun } = await import("../src/lib/sync-run.ts");

const FIELDS = { status: "success", completed_at: "2026-12-04T15:00:00Z", details: { checked: 2 } };
const setUp = (answers) => {
  let attempt = 0;
  fixture.database = recordingDatabase(() => answers[attempt++] ?? { data: null, error: null });
  return fixture.database;
};
const writes = (database) => database.queries.map((query) => [query.calls.find(([name]) => name === "update")?.[1][0], query.calls.find(([name]) => name === "eq")?.[1]]);

test("the outcome is written once, to its own run, when the database accepts it", async () => {
  const database = setUp([{ error: null }]);
  assert.equal(await finishSyncRun("run-7", FIELDS), true);
  assert.deepEqual(writes(database), [[FIELDS, ["id", "run-7"]]]);
});

test("a refused write is tried once more and then succeeds", async () => {
  const database = setUp([{ error: { message: "busy" } }, { error: null }]);
  assert.equal(await finishSyncRun("run-7", FIELDS), true);
  assert.equal(writes(database).length, 2);
});

test("two refusals are logged with the run and its status, and answered with false instead of an error", async () => {
  const logged = mock.method(console, "error", () => undefined);
  try {
    const database = setUp([{ error: { message: "busy" } }, { error: { message: "busy" } }]);
    assert.equal(await finishSyncRun("run-7", { ...FIELDS, status: "failed" }), false);
    assert.equal(writes(database).length, 2, "no third try");
    assert.deepEqual(logged.mock.calls.map((call) => call.arguments), [["A sync run outcome could not be recorded.", { runId: "run-7", status: "failed" }]]);
  } finally { mock.restoreAll(); }
});
