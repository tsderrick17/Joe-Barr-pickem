import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { insertedRow, recordingDatabase, wrote } from "./helpers/recording-database.mjs";

// The Treasurer's book, run through the real route: only the treasurer and the Commissioner may read or tick it, and every tick is kept.
const fixture = globalThis.treasurerFixture = { database: null, player: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/supabase-admin") return shim("export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.treasurerFixture.database[name](...args) });");
    if (specifier === "@/lib/authenticate-active-player") return shim("export const authenticateActivePlayer = async () => ({ ok: true, player: globalThis.treasurerFixture.player });");
    if (specifier === "next/server") return { url: new URL("./helpers/next-server-stub.mjs", import.meta.url).href, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const { GET, POST } = await import("../src/app/api/treasurer/route.ts");

const steve = { id: "s", is_commissioner: false, is_treasurer: true };
const ann = { id: "a", is_commissioner: false, is_treasurer: false };
const rows = {
  players: [{ id: "a", first_name: "Ann" }, { id: "s", first_name: "Steve" }],
  treasurer_payments: [{ player_id: "a", pool: "pickem" }],
  treasurer_payouts: [], bowl_pool_seasons: { id: "b" }, bowl_pool_entries: [{ player_id: "s", status: "active" }], audit_logs: null,
};
async function call(player, method, body) {
  fixture.player = player;
  fixture.database = recordingDatabase((table) => ({ data: rows[table], error: null }));
  const request = new Request("http://localhost/api/treasurer", { method, headers: { authorization: "Bearer x" }, body: body && JSON.stringify(body) });
  const response = await (method === "GET" ? GET : POST)(request);
  return { status: response.status, body: await response.json(), queries: fixture.database.queries };
}

test("anyone but the treasurer and the Commissioner is refused, and nothing is read or written", async () => {
  for (const [method, body] of [["GET"], ["POST", { playerId: "s", pool: "pickem", ticked: true }]]) {
    const refused = await call(ann, method, body);
    assert.equal(refused.status, 403);
    assert.equal(refused.queries.length, 0);
  }
});

test("the book shows a paid box per pool, and no Bowl box for a player who is not in it", async () => {
  const { status, body } = await call(steve, "GET");
  assert.equal(status, 200);
  assert.deepEqual(body.book[0].paid, { pickem: true, survivor: false, bowl: null });
  assert.deepEqual(body.book[1].paid, { pickem: false, survivor: false, bowl: false });
});

test("a tick is saved with who made it and written to the history", async () => {
  const { status, queries } = await call(steve, "POST", { playerId: "a", pool: "survivor", ticked: true });
  assert.equal(status, 200);
  const saved = queries.find((query) => query.table === "treasurer_payments");
  assert.ok(wrote(saved.calls));
  const audit = insertedRow(queries.find((query) => query.table === "audit_logs").calls);
  assert.equal(audit.actor_player_id, "s");
  assert.equal(audit.details.ticked, true);
  assert.equal((await call(steve, "POST", { pool: "golf", ticked: true })).status, 400);
});
