import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";
import { readGradingGamesAndLines } from "../src/lib/grading-dashboard-reads.js";

const fixture = globalThis.gradingReads = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/supabase-admin") return shim("export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.gradingReads.database[name](...args) });");
    if (specifier === "@/lib/require-commissioner") return shim("export const commissionerAccess = async () => ({ ok: true, player: { id: 'c1', is_commissioner: true } });");
    if (specifier === "@/lib/automation-health") return shim("export const checkAutomationHealth = async () => ({ healthy: true, problems: [], providerAllowance: null });");
    if (specifier === "@/lib/watchdog-status") return shim("export const getWatchdogStatus = async () => ({ healthy: true, openAlerts: [], recentAlerts: [] });");
    if (specifier === "@/lib/season-ladder") return shim("export const loadSeasonLadder = async () => ({ counts: new Map(), runs: 0, since: null });");
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";

test("the dashboard shares one selected-period game read with the lines lookup", async () => {
  const calls = [];
  let finishGames;
  const result = readGradingGamesAndLines(
    () => { calls.push("games"); return new Promise((resolve) => { finishGames = resolve; }); },
    async (ids) => { calls.push(["lines", ids]); return { data: [{ game_id: ids[0], locked_spread: 3 }], error: null }; },
  );
  assert.deepEqual(calls, ["games"]);
  finishGames({ data: [{ id: "game-1", kickoff_at: "2026-10-05T20:00:00Z" }, { id: "game-2", kickoff_at: "2026-10-05T23:00:00Z" }], error: null });
  const [games, lines] = await Promise.all([result.games, result.lines]);
  assert.equal(games.data.length, 2);
  assert.deepEqual(lines.data, [{ game_id: "game-1", locked_spread: 3 }]);
  assert.deepEqual(calls, ["games", ["lines", ["game-1", "game-2"]]]);
});

test("empty or failed game reads keep the line lookup bounded to an empty ID list", async () => {
  for (const gameResult of [{ data: [], error: null }, { data: null, error: { message: "unavailable" } }]) {
    let ids;
    const result = readGradingGamesAndLines(
      async () => gameResult,
      async (gameIds) => { ids = gameIds; return { data: [], error: null }; },
    );
    await Promise.all([result.games, result.lines]);
    assert.deepEqual(ids, []);
  }
});

test("the grading dashboard reads the chosen week's games once, and looks up their lines from that same read", async () => {
  const { GET } = await import("../src/app/api/admin/grading-dashboard/route.ts");
  const { NextRequest } = await import("next/server.js");
  const WEEK_GAMES = [{ id: "game-1", kickoff_at: "2026-10-05T17:00:00Z", status: "scheduled" }, { id: "game-2", kickoff_at: "2026-10-05T20:00:00Z", status: "scheduled" }];
  const eqValue = (calls, column) => calls.find(([name, args]) => name === "eq" && args[0] === column)?.[1][1];
  fixture.database = recordingDatabase((table, calls) => {
    if (calls.some(([name]) => name === "maybeSingle")) return { data: table === "seasons" ? { id: "s1", year: 2026, state: "active" } : null, error: null };
    if (table === "scoring_periods") return { data: [{ id: "w5", display_name: "Week 5", period_type: "regular", status: "active", display_order: 5 }], error: null };
    if (table === "games" && eqValue(calls, "scoring_period_id") === "w5") return { data: WEEK_GAMES, error: null };
    return { data: [], error: null, count: 0 };
  });
  const response = await GET(new NextRequest("http://localhost/api/admin/grading-dashboard"));
  assert.equal(response.status, 200);
  const weekReads = fixture.database.queries.filter((query) => query.table === "games" && eqValue(query.calls, "scoring_period_id") === "w5");
  assert.equal(weekReads.length, 1, "no second read just for the game ids");
  const [linesRead] = fixture.database.queries.filter((query) => query.table === "game_lines");
  assert.deepEqual(linesRead.calls.find(([name]) => name === "in")[1], ["game_id", ["game-1", "game-2"]]);
});
