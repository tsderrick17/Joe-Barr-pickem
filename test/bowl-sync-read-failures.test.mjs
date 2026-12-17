import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { recordingDatabase, wrote } from "./helpers/recording-database.mjs";

// The Bowl sync never mistakes a failed database read for an empty season: each read on a game-day run is failed in turn, and the run must stop
// with that read named, not carry on as if there were no season, games or lines. (The import's own reads are failed in bowl-schedule-sync.test.mjs.)
const GAME = { id: "game-1", provider_game_id: "espn:401", odds_event_id: null, kickoff_at: "2026-12-20T17:00:00Z", line_lock_at: "2026-12-20T13:00:00Z", away_team_id: "a", home_team_id: "b", status: "scheduled", order_index: 1, bowl_name: "Fixture Bowl" };
const answer = (table, calls) => {
  if (wrote(calls)) return { data: null, error: null };
  if (table === "bowl_pool_seasons") return { data: { id: "season-1", player_visible_at: "2026-12-07T08:00:00Z", first_kickoff_at: GAME.kickoff_at }, error: null };
  if (table === "bowl_pool_games") return { data: [GAME], error: null };
  if (table === "bowl_pool_game_lines") return { data: [], error: null };
  throw new Error(`unexpected table ${table}`);
};
globalThis.bowlReadFixture = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.bowlReadFixture.database[name](...args) });", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
delete process.env.BOWL_POOL_ODDS_API_ENABLED;
const { syncBowlPool } = await import("../src/lib/sync-bowl-pool.ts");

const NOW = new Date("2026-12-20T18:00:00Z");
const realFetch = globalThis.fetch;
// Runs the sync with ESPN answering and the read numbered `failAt` (counting from 0) failing; returns the reads made and how the run ended.
const run = async (failAt = -1) => {
  const reads = []; let failed = null;
  bowlReadFixture.database = recordingDatabase((table, calls) => {
    if (wrote(calls)) return answer(table, calls);
    const read = `${table}: ${calls.map(([name]) => name).join(".")}`;
    if (reads.push(read) - 1 === failAt) { failed = read; return { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }; }
    return answer(table, calls);
  });
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ events: [] }) });
  try { return { reads, failed, result: await syncBowlPool(NOW) }; } catch (error) { return { reads, failed, error }; } finally { globalThis.fetch = realFetch; }
};

test("every database read on a game-day run stops the run when it fails", async () => {
  const clean = await run();
  assert.equal(clean.error, undefined, "with every read answering, the run succeeds");
  assert.ok(clean.reads.length >= 8, `the run reads the season, games, lines, scores and statuses (${clean.reads.length} reads)`);
  for (let index = 0; index < clean.reads.length; index += 1) {
    const { failed, error, result } = await run(index);
    // The score-correction look (competition parity audit, 2026-12-17) is the one deliberate exception, like the NFL's: its failed read is a
    // warning and the run carries on, because a correction can always wait for the next run while scores and grades cannot.
    const read = clean.reads[index];
    if (/^(bowl_score_correction_reviews: |bowl_pool_games: select\.eq\.gte)/.test(read)) {
      assert.equal(error, undefined, `${read}: the correction look never stops the run`);
      assert.equal(result.scoreCorrections.failed, true, `${read}: and says it failed`);
      continue;
    }
    assert.ok(error, `${failed}: a failed read let the run finish as ${JSON.stringify(result)?.slice(0, 120)}`);
    assert.match(error.message, /could not be loaded/, `${failed}: the run stops naming what could not be read`);
  }
});
