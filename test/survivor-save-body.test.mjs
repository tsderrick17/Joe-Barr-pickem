import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/route-cost-harness.mjs";
import { buildPool } from "./helpers/pool-fixture.mjs";
import { createFakeDatabase } from "./helpers/fake-pool-database.mjs";
import { seasonYearAt } from "../src/lib/season.ts";

// The real Survivor save (POST /api/survivor) over the shared fake pool: a missing, malformed or half-filled body is refused with a 400 before the
// pick can be touched, and a complete one reaches the database's own replace function.
const { POST } = await import("../src/app/api/survivor/route.ts");
const save = async (body) => {
  const { tables } = buildPool({ seasonYear: seasonYearAt(new Date()), scenario: "early_regular" });
  const db = globalThis.routeCostDb = createFakeDatabase(tables, { rpc: { replace_unlocked_survivor_pick: () => null } });
  globalThis.routeCostPlayer = { id: "p1", active: true, is_commissioner: false };
  const response = await POST(new Request("http://localhost/api/survivor", { method: "POST", headers: { authorization: "Bearer fixture", "content-type": "application/json" }, body }));
  return { status: response.status, replaced: db.requests.filter((request) => request.kind === "rpc" && request.table === "replace_unlocked_survivor_pick").length };
};

test("a Survivor save with a missing, malformed or half-filled body is refused before the pick is touched", async () => {
  for (const body of [undefined, "", "null", "[]", "{broken", JSON.stringify({ gameId: "g1" }), JSON.stringify({ teamId: "t1" }), JSON.stringify({ gameId: 5, teamId: "t1" })]) {
    assert.deepEqual(await save(body), { status: 400, replaced: 0 }, String(body));
  }
});

test("a complete Survivor save reaches the database's replace function", async () => {
  const { replaced } = await save(JSON.stringify({ gameId: null, teamId: null }));
  assert.equal(replaced, 1, "clearing the pick goes through the same database function");
});
