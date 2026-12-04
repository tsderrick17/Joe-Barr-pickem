import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// Bowl emails sent through the real delivery code against a scripted database and a recording mail service: who gets
// them (active Bowl entries of that season with emails on; for a pick reminder, only those still missing a pick), and
// that the recap and lines emails freeze their picture before sending.
const fixture = globalThis.bowlEmailFixture = { database: null, snapshots: [] };
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/supabase-admin") return shim("export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.bowlEmailFixture.database[name](...args) });");
    if (specifier === "@/lib/bowl-pool-recap") return shim([
      "export const ensureBowlDailyRecapSnapshot = async (id, snapshot) => { globalThis.bowlEmailFixture.snapshots.push(['recap', id]); return snapshot ?? { kind: 'bowl', frozen: id }; };",
      "export const ensureBowlLineLockSnapshot = async (id, snapshot) => { globalThis.bowlEmailFixture.snapshots.push(['lines', id]); return snapshot ?? { kind: 'bowl-lines', frozen: id }; };",
    ].join("\n"));
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
process.env.BREVO_API_KEY = "fixture-key";
process.env.BREVO_SENDER_EMAIL = "verified@fixture.invalid";
const { deliverEmailReminder } = await import("../src/lib/email-reminders.ts");

const person = (id, enabled = true) => ({ id, notification_email: `${id}@fixture.invalid`, email_notifications_enabled: enabled });
const ENTRIES = [
  { id: "e1", player_id: "p1", status: "active", season_id: "s1", players: person("p1") },
  { id: "e2", player_id: "p2", status: "active", season_id: "s1", players: person("p2") },
  { id: "e3", player_id: "p3", status: "active", season_id: "s1", players: person("p3", false) },   // emails off
  { id: "e4", player_id: "p4", status: "withdrawn", season_id: "s1", players: person("p4") },         // gave up the seat
  { id: "e5", player_id: "p5", status: "active", season_id: "s0", players: person("p5") },            // last season
];
const OPEN_GAME = { id: "g1", season_id: "s1", kickoff_at: "2099-12-27T18:00:00Z", status: "scheduled" };
const PICKS = [{ entry_id: "e2", game_id: "g1" }];

const filtered = (rows, calls) => calls.filter(([name]) => name === "eq").reduce((kept, [, [column, value]]) => kept.filter((row) => !(column in row) || row[column] === value), rows);
async function send(reminder) {
  fixture.snapshots = [];
  const sent = [];
  fixture.database = recordingDatabase((table, calls) => {
    const insert = calls.find(([name]) => name === "insert");
    if (insert) return { data: { id: "receipt", ...insert[1][0], status: "sending", attempt_count: 1 }, error: null };
    if (calls.some(([name]) => name === "update")) return { data: { id: "receipt", status: "sent" }, error: null };
    if (table === "bowl_pool_games") return { data: calls.some(([name]) => name === "maybeSingle") ? OPEN_GAME : [OPEN_GAME], error: null };
    if (table === "bowl_pool_entries") return { data: filtered(ENTRIES, calls), error: null };
    if (table === "bowl_pool_picks") return { data: PICKS, error: null };
    return { data: null, error: null };
  });
  mock.method(globalThis, "fetch", async (_url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 201, json: async () => ({ messageId: "m" }) }; });
  try {
    await deliverEmailReminder({ audience: "all_active", title: "Title", body: "Body", automation_key: null, recap_snapshot: null, source_game_ids: ["g1"], ...reminder });
  } finally { mock.restoreAll(); }
  return sent.flatMap((email) => email.to.map((to) => to.email)).sort();
}

test("Bowl emails go to this season's active entries with emails on, and no one else", async () => {
  assert.deepEqual(await send({ id: "r-recap", category: "bowl_daily_recap" }), ["p1@fixture.invalid", "p2@fixture.invalid"]);
});

test("a Bowl pick reminder goes only to the active entries still missing a pick", async () => {
  assert.deepEqual(await send({ id: "r-due", category: "bowl_pick_due" }), ["p1@fixture.invalid"], "p2 already picked");
});

test("the recap and lines emails freeze their picture before they are sent, each its own", async () => {
  await send({ id: "r-recap", category: "bowl_daily_recap" });
  assert.deepEqual(fixture.snapshots, [["recap", "r-recap"]]);
  await send({ id: "r-lines", category: "bowl_line_lock" });
  assert.deepEqual(fixture.snapshots, [["lines", "r-lines"]]);
  await send({ id: "r-due", category: "bowl_pick_due" });
  assert.deepEqual(fixture.snapshots, [], "a pick reminder has no picture to freeze");
});
