import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The Bowl emails' frozen pictures, built by the real code against a scripted database: the official-lines email shows
// only locked lines, and the daily recap reads players by columns that exist (it once asked for a last_name that is not
// there, and the whole recap failed).
const fixture = globalThis.bowlRecapSnapshot = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: `data:text/javascript,${encodeURIComponent("export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.bowlRecapSnapshot.database[name](...args) });")}`, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { ensureBowlLineLockSnapshot, ensureBowlDailyRecapSnapshot } = await import("../src/lib/bowl-pool-recap.ts");

// Like the real database, a read that names a players column that does not exist fails.
const PLAYER_COLUMNS = new Set(["id", "first_name"]);
const unknownPlayerColumn = (calls) => {
  const select = calls.find(([name]) => name === "select")?.[1][0] ?? "";
  const embedded = select.match(/players\(([^)]*)\)/)?.[1];
  return embedded?.split(",").map((column) => column.trim()).find((column) => !PLAYER_COLUMNS.has(column));
};
function scripted(tables) {
  fixture.database = recordingDatabase((table, calls) => {
    const missing = unknownPlayerColumn(calls);
    if (missing) return { data: null, error: { message: `column players_1.${missing} does not exist` } };
    const rows = typeof tables[table] === "function" ? tables[table](calls) : tables[table];
    return { data: rows ?? [], error: null };
  });
}
const team = (short_name) => ({ short_name });
const eqValue = (calls, column) => calls.find(([name, args]) => name === "eq" && args[0] === column)?.[1][1];

test("the official-lines email shows only locked lines, and leaves out a game called off", async () => {
  scripted({
    push_reminders: { source_game_ids: ["g1", "g2", "g3"] },
    bowl_pool_games: [
      { id: "g2", bowl_name: "Sugar Bowl", kickoff_at: "2027-01-02T01:45:00Z", status: "scheduled", away_team_id: "a2", home_team_id: "h2", away: team("Georgia"), home: team("Texas"), bowl_pool_game_lines: [{ favorite_team_id: "a2", locked_spread: 7, locked_at: null }] },
      { id: "g1", bowl_name: "Rose Bowl", kickoff_at: "2027-01-01T22:00:00Z", status: "scheduled", away_team_id: "a1", home_team_id: "h1", away: team("Ohio St"), home: team("Oregon"), bowl_pool_game_lines: [{ favorite_team_id: "a1", locked_spread: 3.5, locked_at: "2027-01-01T12:00:00Z" }] },
      { id: "g3", bowl_name: "Called Off Bowl", kickoff_at: "2027-01-01T18:00:00Z", status: "cancelled", away_team_id: "a3", home_team_id: "h3", away: team("X"), home: team("Y"), bowl_pool_game_lines: [] },
    ],
  });
  const snapshot = await ensureBowlLineLockSnapshot("r-lines", null, { persist: false });
  assert.equal(snapshot.day, "Friday, January 1");
  assert.deepEqual(snapshot.games, [
    { name: "Rose Bowl", time: "5:00 PM ET", favorite: "Ohio St", underdog: "Oregon", line: "-3.5" },   // in kickoff order, with its time (owner, 2026-12-15)
    { name: "Sugar Bowl", time: "8:45 PM ET", favorite: "Texas", underdog: "Georgia", line: "—" },
  ], "a preliminary line is not official: no number, and no favourite taken from it");
});

test("the daily recap reads players by columns that exist, and builds the standings, eliminations and champions", async () => {
  const SEASON_GAMES = [{ id: "g1", status: "final" }, { id: "g2", status: "final" }, { id: "g3", status: "scheduled" }, { id: "g4", status: "cancelled" }];
  scripted({
    push_reminders: (calls) => (eqValue(calls, "id") === "r-recap"
      ? { source_game_ids: ["g2"] }
      : [{ id: "r-old", source_game_ids: ["g1"], recap_snapshot: { eliminatedToday: ["Cy"] } }]),
    bowl_pool_games: (calls) => (eqValue(calls, "season_id") ? SEASON_GAMES : [
      { id: "g2", season_id: "s1", bowl_name: "Rose Bowl", kickoff_at: "2026-12-31T22:00:00Z", status: "final", away_score: 31, home_score: 17, away_team_id: "a1", home_team_id: "h1", away: team("Ohio St"), home: team("Oregon"), bowl_pool_game_lines: [{ favorite_team_id: "a1", locked_spread: 3.5 }] },
    ]),
    bowl_pool_entries: [
      { id: "e4", player_id: "p4", players: { first_name: "Di" } },
      { id: "e2", player_id: "p2", players: { first_name: "Bo" } },
      { id: "e3", player_id: "p3", players: { first_name: "Cy" } },
      { id: "e1", player_id: "p1", players: { first_name: "Ann" } },
    ],
    bowl_pool_game_results: [
      { entry_id: "e1", game_id: "g1", result: "win" }, { entry_id: "e1", game_id: "g2", result: "win" },
      { entry_id: "e2", game_id: "g1", result: "win" }, { entry_id: "e2", game_id: "g2", result: "loss" },
      { entry_id: "e3", game_id: "g1", result: "loss" }, { entry_id: "e3", game_id: "g2", result: "loss" },
      { entry_id: "e4", game_id: "g1", result: "loss" }, { entry_id: "e4", game_id: "g2", result: "loss" },
    ],
    bowl_pool_championships: [],
    // Di made no pick on the Rose Bowl, so it counted as a loss.
    bowl_pool_picks: [{ entry_id: "e1", game_id: "g2", selected_team_id: "a1" }, { entry_id: "e2", game_id: "g2", selected_team_id: "h1" }, { entry_id: "e3", game_id: "g2", selected_team_id: "h1" }],
  });
  const snapshot = await ensureBowlDailyRecapSnapshot("r-recap", null, { persist: false });
  assert.equal(snapshot.day, "December 31");
  assert.deepEqual(snapshot.games, [{ name: "Rose Bowl", time: "5:00 PM ET", favorite: "Ohio St", underdog: "Oregon", line: "-3.5", favoriteScore: 31, underdogScore: 17, status: "final" }]);
  // Each pick is the team picked and how it did, like the NFL recap (owner, 2026-12-16); no pick that counted as a loss is "— L".
  assert.deepEqual(snapshot.rows.map((row) => `${row.name} ${row.wins} ${row.results.join(" | ")}`), ["Ann 2 OHIO ST W", "Bo 1 OREGON L", "Cy 0 OREGON L", "Di 0 — L"], "most wins first, then by name");
  assert.deepEqual(snapshot.eliminatedToday, ["Di"], "Cy went out in an earlier recap; Di (0 wins, 1 game left since the cancelled one never counts, leader on 2) goes out today");
  assert.equal(snapshot.remaining, 3);
  // Three of the four bowls are done (two final, one called off), past two thirds, so the recap says how many remain.
  assert.equal(snapshot.copy, "Di was eliminated today.");
  assert.equal(snapshot.remainingNote, "3 entries remain.", "kept apart, for the quiet line under the results picture");
});
