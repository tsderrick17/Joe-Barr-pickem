import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The real Rail route (GET), with sign-in replaced and a database that honours the filters it is given: a deleted note is gone from the live chat for
// every viewer, the Commissioner included (the soft-deleted row stays in the table for recovery).
const MESSAGES = [
  { id: "m1", player_id: "al", body: "Go Bills", created_at: "2026-12-04T15:00:00Z", deleted_at: null, is_moderator: false },
  { id: "m2", player_id: "cy", body: "removed", created_at: "2026-12-04T15:05:00Z", deleted_at: "2026-12-04T15:06:00Z", is_moderator: false },
  { id: "m3", player_id: "boss", body: "Lines are in", created_at: "2026-12-04T15:10:00Z", deleted_at: null, is_moderator: true },
];
const respond = (table, calls) => {
  if (table === "seasons") return { data: { id: "season-1" }, error: null };
  if (table === "pool_chat_messages") {
    const live = calls.some(([name, args]) => name === "is" && args[0] === "deleted_at" && args[1] === null);
    return { data: MESSAGES.filter((message) => !live || !message.deleted_at).reverse(), error: null };
  }
  if (table === "players") return { data: [{ id: "al", first_name: "Al" }, { id: "cy", first_name: "Cy" }], error: null };
  return { data: null, error: null };
};
const fixture = globalThis.railFixture = { database: null, viewer: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/supabase-admin") return shim("export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.railFixture.database[name](...args) });");
    if (specifier === "@/lib/authenticated-profile-player") return shim("export const profilePlayerAccess = async () => ({ ok: true, player: globalThis.railFixture.viewer });");
    if (specifier === "@/lib/player-activity") return shim("export const recordPlayerActivity = async () => undefined;");
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { NextRequest } = await import("next/server.js");
const { GET } = await import("../src/app/api/pool-chat/route.ts");

const read = async (viewer) => {
  fixture.viewer = viewer;
  fixture.database = recordingDatabase(respond);
  const response = await GET(new NextRequest("https://pickem.invalid/api/pool-chat"));
  assert.equal(response.status, 200);
  return (await response.json()).messages.map((message) => message.id);
};

test("deleted Rail notes stay out of every live chat view, the Commissioner's included", async () => {
  assert.deepEqual(await read({ id: "al", is_commissioner: false }), ["m1", "m3"]);
  assert.deepEqual(await read({ id: "boss", is_commissioner: true }), ["m1", "m3"]);
});
