import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";
import { espnGameIsFinal, espnHeadline, headlineIsPoolGame } from "../src/lib/bowl-pool-espn-schedule.js";

// Last season through the real Bowl worker (owner, 2026-12-03). ESPN's answer for the whole 2025 postseason, as recorded in
// test/fixtures/espn-bowls-2025.json, is handed to the worker with last season's 46 pool games waiting on it, and every game must come out final
// with exactly ESPN's score for each side: overtime finals included, the away and home scores never swapped, nothing else finalized.
// The grading of those scores is replayed on the real database in test/integration/bowl-pool-replay-2025.test.mjs.
const fixture = JSON.parse(await readFile(new URL("./fixtures/espn-bowls-2025.json", import.meta.url), "utf8"));
const poolEvents = fixture.events.filter((event) => headlineIsPoolGame(espnHeadline(event)));
const NOW = new Date("2026-01-21T12:00:00Z");   // the morning after last season's championship

const games = poolEvents.map((event, index) => ({
  id: `game-${index + 1}`, provider_game_id: `espn:${event.id}`, odds_event_id: null, kickoff_at: event.date, line_lock_at: event.date,
  away_team_id: `away-${index}`, home_team_id: `home-${index}`, status: "live", order_index: index + 1, espn_cancelled_seen_at: null,
}));
const respond = (table, calls) => {
  const names = calls.map(([name]) => name);
  if (table === "bowl_pool_seasons") return { data: { id: "season-2025", player_visible_at: "2025-12-07T08:00:00Z", first_kickoff_at: games[0].kickoff_at }, error: null };
  if (table === "bowl_pool_games") return names.includes("update") ? { data: null, error: null } : { data: games, error: null };
  if (table === "bowl_pool_game_lines") return { data: [], error: null };
  throw new Error(`unexpected table ${table}`);
};
globalThis.bowlReplayFixture = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.bowlReplayFixture.database[name](...args) });", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
delete process.env.BOWL_POOL_ODDS_API_ENABLED;
const { syncBowlPool } = await import("../src/lib/sync-bowl-pool.ts");

test("last season's ESPN answer, through the real Bowl worker: all 46 pool games final with ESPN's own score for each side", async () => {
  assert.equal(poolEvents.length, 46);
  assert.ok(poolEvents.every(espnGameIsFinal), "ESPN called every one of them final");
  assert.equal(poolEvents.filter((event) => /OT/.test(event.status.type.detail)).length, 2, "two of them went to overtime (one to four overtimes)");

  const database = recordingDatabase(respond);
  globalThis.bowlReplayFixture.database = database;
  const realFetch = globalThis.fetch;
  const asked = [];
  // The schedule pull reads the same ESPN answer; it is left out here (no event carries its season), so this run is about the scores alone.
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    if (!String(url).startsWith("https://site.api.espn.com/")) throw new Error(`unexpected request ${url}`);
    return { ok: true, json: async () => ({ events: fixture.events.map((event) => ({ ...event, season: undefined })) }) };
  };
  let result;
  try { result = await syncBowlPool(NOW); } finally { globalThis.fetch = realFetch; }

  assert.ok(asked.every((url) => url.includes("seasontype=3") && url.includes("dates=2025")), "it asks ESPN for last season's postseason");
  assert.equal(result.finalizedGames, 46);
  assert.equal(result.gamesCancelled, 0);
  const finals = database.queries.filter((query) => query.table === "bowl_pool_games").flatMap((query) => {
    const update = query.calls.find(([name]) => name === "update")?.[1][0];
    const id = query.calls.find(([name, args]) => name === "eq" && args[0] === "id")?.[1][1];
    return update?.status === "final" ? [{ id, ...update }] : [];
  });
  assert.equal(finals.length, 46, "each game is saved final exactly once");
  for (const [index, event] of poolEvents.entries()) {
    const competitors = event.competitions[0].competitors;
    const score = (side) => Number(competitors.find((competitor) => competitor.homeAway === side).score);
    const saved = finals.find((row) => row.id === games[index].id);
    assert.deepEqual({ away: saved?.away_score, home: saved?.home_score }, { away: score("away"), home: score("home") }, `${espnHeadline(event)}: ${event.name}, ${event.status.type.detail}`);
  }
  // Grading follows in the same run, in one database call.
  assert.ok(database.rpcCalls.some((call) => call.name === "grade_bowl_pool_final_picks"));
});
