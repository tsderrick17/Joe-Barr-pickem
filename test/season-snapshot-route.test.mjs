import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

// The real Season Snapshot route with sign-in and the loader replaced by recorders: nothing is read until the player is signed in,
// a refused sign-in answers with its own status, and every player (the Commissioner too) reads the same chart.
const fixture = globalThis.snapshotRoute = { access: null, loads: [], result: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/authenticate-active-player") return { url: "data:text/javascript,export const authenticateActivePlayer = async () => globalThis.snapshotRoute.access;", shortCircuit: true };
    if (specifier === "@/lib/season-snapshot-loader") return { url: "data:text/javascript,export const loadSeasonSnapshot = async (...args) => { globalThis.snapshotRoute.loads.push(args.length); return globalThis.snapshotRoute.result; };", shortCircuit: true };
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    return nextResolve(specifier, context);
  },
});
const { NextRequest } = await import("next/server.js");
const { GET } = await import("../src/app/api/season-snapshot/route.ts");
const call = async (access, result = { ok: true, payload: { weeks: [] } }) => {
  Object.assign(fixture, { access, result, loads: [] });
  const response = await GET(new NextRequest("https://pickem.invalid/api/season-snapshot"));
  return { status: response.status, body: await response.json(), cache: response.headers.get("cache-control"), loads: fixture.loads };
};

test("a refused sign-in answers with its own status and nothing is read", async () => {
  for (const status of [401, 403, 500, 503]) {
    const answer = await call({ ok: false, status, code: `code-${status}` });
    assert.equal(answer.status, status);
    assert.equal(answer.body.code, `code-${status}`);
    assert.deepEqual(answer.loads, [], `no snapshot read on ${status}`);
  }
});

test("a signed-in player gets the chart, unstored; the Commissioner reads the very same one", async () => {
  const player = await call({ ok: true, player: { is_commissioner: false } });
  assert.deepEqual({ status: player.status, loads: player.loads, cache: player.cache }, { status: 200, loads: [0], cache: "private, no-store" });
  const commissioner = await call({ ok: true, player: { is_commissioner: true } }, { ok: true, payload: null });
  assert.deepEqual({ status: commissioner.status, loads: commissioner.loads }, { status: 403, loads: [0] }, "no early chart for the Commissioner");
});

test("before release a player is told the Snapshot is not open yet", async () => {
  const early = await call({ ok: true, player: { is_commissioner: false } }, { ok: true, payload: null });
  assert.equal(early.status, 403);
});
