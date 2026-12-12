import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { recordingDatabase, wrote } from "./helpers/recording-database.mjs";

// The real line-lock run (lockDueLines) with its database scripted and The Odds API stubbed: every official line, its history and its audit entry
// go through the one atomic database function, a refused save stops the run, and a PK line names the home team.
const fixture = globalThis.lineLockRun = { database: null, warnings: [] };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.lineLockRun.database[name](...args) });", shortCircuit: true };
    if (specifier === "@/lib/void-disrupted-picks") return { url: "data:text/javascript,export const voidDisruptedPicks = async () => undefined;", shortCircuit: true };
    if (specifier === "@/lib/operational-warnings") return { url: "data:text/javascript,export const noteOperationalWarning = async (...args) => { globalThis.lineLockRun.warnings.push(args); };", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
process.env.ODDS_API_KEY = "fixture-odds-key";
const { lockDueLines } = await import("../src/lib/lock-due-lines.ts");

const NOW = new Date("2026-12-06T16:00:00Z");
const games = [
  { id: "g-fav", odds_event_id: "ev-fav", away_team_id: "buf", home_team_id: "mia", kickoff_at: "2026-12-06T18:00:00Z", line_lock_at: "2026-12-06T15:00:00Z" },
  { id: "g-pk", odds_event_id: "ev-pk", away_team_id: "nyj", home_team_id: "ne", kickoff_at: "2026-12-06T18:00:00Z", line_lock_at: "2026-12-06T15:00:00Z" },
];
const teams = [["buf", "Buffalo Bills"], ["mia", "Miami Dolphins"], ["nyj", "New York Jets"], ["ne", "New England Patriots"]].map(([id, full_name]) => ({ id, full_name }));
const spreads = (id, outcomes) => ({ id, bookmakers: [{ key: "draftkings", markets: [{ key: "spreads", outcomes }] }] });
const odds = [
  spreads("ev-fav", [{ name: "Buffalo Bills", point: -3.5 }, { name: "Miami Dolphins", point: 3.5 }]),
  spreads("ev-pk", [{ name: "New York Jets", point: 0 }, { name: "New England Patriots", point: 0 }]),
];
let fetches = 0;
globalThis.fetch = async () => (fetches++, new Response(JSON.stringify(odds), { status: 200, headers: { "x-requests-remaining": "400" } }));

const setUp = ({ lockAnswer = (args) => ({ data: args.decisions.length, error: null }), earlierRuns = [] } = {}) => {
  fixture.warnings = [];
  fetches = 0;
  fixture.database = recordingDatabase((table) => {
    if (table === "games") return { data: games, error: null };
    if (table === "teams") return { data: teams, error: null };
    if (table === "sync_runs") return { data: earlierRuns, error: null };
    return { data: [], error: null };
  }, { rpc: (name, args) => (name === "lock_official_lines_atomically" ? lockAnswer(args) : { data: null, error: null }) });
  return fixture.database;
};
const locks = (database) => database.rpcCalls.filter((call) => call.name === "lock_official_lines_atomically");

test("every due line is saved in one call to the atomic function, never written row by row", async () => {
  const database = setUp();
  const result = await lockDueLines(NOW);
  assert.equal(locks(database).length, 1);
  assert.deepEqual(locks(database)[0].args.decisions.map((decision) => [decision.game_id, decision.spread]), [["g-fav", 3.5], ["g-pk", 0]]);
  assert.equal(locks(database)[0].args.locked_at, NOW.toISOString());
  for (const table of ["game_lines", "spread_history", "audit_logs"]) {
    assert.equal(database.queries.some((query) => query.table === table && wrote(query.calls)), false, `nothing written to ${table} directly`);
  }
  assert.equal(result.lockedGames, 2);
  assert.ok(database.queries.some((query) => query.table === "sync_runs" && query.calls.some(([name, args]) => name === "insert" && args[0].status === "success")));
});

test("a PK line names the home team as the favourite", async () => {
  const database = setUp();
  const result = await lockDueLines(NOW);
  const pk = locks(database)[0].args.decisions.find((decision) => decision.game_id === "g-pk");
  assert.deepEqual({ favorite: pk.favorite_team_id, pickEm: pk.pick_em }, { favorite: "ne", pickEm: true });
  assert.equal(result.pickEmLocks, 1);
});

test("when the atomic save is refused the run stops with that reason and is recorded as failed", async () => {
  for (const lockAnswer of [() => ({ data: null, error: { message: "refused" } }), () => ({ data: null, error: null })]) {
    const database = setUp({ lockAnswer });
    await assert.rejects(lockDueLines(NOW), { message: "The official game lines could not be saved." });
    const runs = database.queries.filter((query) => query.table === "sync_runs").map((query) => query.calls.find(([name]) => name === "insert")?.[1][0]).filter(Boolean);   // the read of earlier asks is not a record
    assert.deepEqual(runs.map((run) => [run.status, run.error_message]), [["failed", "The official game lines could not be saved."]]);
  }
});

// Audit D1: a game that came back without a line half a minute ago waits before the next paid ask, and the wait is not recorded.
test("a game that just came back without a line is not asked for again yet", async () => {
  const earlierRuns = [{ completed_at: new Date(NOW.getTime() - 30_000).toISOString(), details: { providerRequested: true, missingGameIds: ["g-fav", "g-pk"] } }];
  const database = setUp({ earlierRuns });
  const result = await lockDueLines(NOW);
  assert.deepEqual([result.dueGames, result.waitingGames, fetches], [0, 2, 0], "no Odds credit spent");
  assert.equal(database.queries.some((query) => query.table === "sync_runs" && query.calls.some(([name]) => name === "insert")), false);
  // A minute on, it is asked for again.
  const later = await lockDueLines(new Date(NOW.getTime() + 60_000));
  assert.deepEqual([later.lockedGames, fetches], [2, 1]);
});
