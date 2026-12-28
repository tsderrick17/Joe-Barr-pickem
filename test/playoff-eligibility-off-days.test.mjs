import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { recordingDatabase, wrote } from "./helpers/recording-database.mjs";
import { calculatePlayoffEligibility } from "../src/lib/playoff-math.js";

// The database takes no eligibility snapshot on a day without a playoff game (or while an earlier day is still being
// graded). The real loader must still answer, and still put out a player who can no longer catch the leader.
const fixture = globalThis.offDayFixture = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: `data:text/javascript,${encodeURIComponent("export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.offDayFixture.database[name](...args) });")}`, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const { loadPlayoffEligibility } = await import("../src/lib/playoff-eligibility.ts");

const PERIODS = [
  { id: "w18", display_order: 18, period_type: "regular", status: "complete", max_picks: 2 },
  { id: "wild", display_order: 19, period_type: "playoff", status: "active", max_picks: 6 },
  { id: "div", display_order: 20, period_type: "playoff", status: "upcoming", max_picks: 4 },
  { id: "conf", display_order: 21, period_type: "playoff", status: "upcoming", max_picks: 2 },
  { id: "sb", display_order: 22, period_type: "playoff", status: "upcoming", max_picks: 1 },
];
// Fifteen settled regular-season games, and Saturday's six Wild Card games still to come.
const regular = Array.from({ length: 15 }, (_, index) => ({ id: `r${index}`, scoring_period_id: "w18", kickoff_at: "2027-01-10T18:00:00Z", status: "final" }));
const GAMES = [...regular, ...Array.from({ length: 6 }, (_, index) => ({ id: `w${index}`, scoring_period_id: "wild", kickoff_at: "2027-01-16T21:30:00Z", status: "scheduled" }))];
const players = [{ id: "leader" }, { id: "close" }, { id: "shane" }];
const wins = (player_id, count) => regular.slice(0, count).map((game) => ({ player_id, game_id: game.id, result: "win" }));
// The playoffs can still give 6 + 4 + 2 + 1 = 13 wins: 2 + 13 ties the leader's 15, 1 + 13 cannot.
const PICKS = [...wins("leader", 15), ...wins("close", 2), ...wins("shane", 1)];

test("on a Tuesday of Wild Card week a player who cannot catch the leader is already out, and nothing is written", async () => {
  fixture.database = recordingDatabase((table) => ({ data: { scoring_periods: PERIODS, games: GAMES, picks: PICKS, pickem_forfeits: [] }[table], error: null }), { rpc: () => ({ data: [{ snapshot_day: null }], error: null }) });
  mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-12T17:00:00Z") });
  try {
    const result = await loadPlayoffEligibility("season", "wild", players);
    assert.equal(result.applies, true);
    assert.deepEqual([...result.eliminatedPlayerIds], ["shane"]);
    assert.ok(fixture.database.queries.every((query) => !wrote(query.calls)));
  } finally { mock.timers.reset(); }
});

test("a pick still waiting for its grade keeps its own player alive without raising the leader", () => {
  const picks = [...PICKS, { player_id: "shane", game_id: "r14", result: "pending" }, { player_id: "leader", game_id: "r13", result: "pending" }];
  const result = calculatePlayoffEligibility({ players, periods: PERIODS, games: GAMES, picks, targetPeriodId: "wild", now: new Date("2027-01-12T17:00:00Z") });
  assert.equal(result.leaderWinsAtDayStart, 15);
  assert.deepEqual([...result.eliminatedPlayerIds], []);
});

// Owner, 2026-12-28: the same day-start rule before the playoffs.
test("in the regular season a player is out the morning they can no longer tie, and not a day sooner", () => {
  const periods = [
    ...Array.from({ length: 16 }, (_, index) => ({ id: `p${index + 1}`, display_order: index + 1, period_type: "regular", status: "complete", max_picks: 2 })),
    { id: "p17", display_order: 17, period_type: "regular", status: "active", max_picks: 2 },
    { id: "p18", display_order: 18, period_type: "regular", status: "upcoming", max_picks: 2 },
    ...PERIODS.slice(1).map((period) => ({ ...period, status: "upcoming" })),
  ];
  const played = Array.from({ length: 30 }, (_, index) => ({ id: `old${index}`, scoring_period_id: `p${(index % 16) + 1}`, kickoff_at: "2026-12-20T18:00:00Z", status: "final" }));
  const week = [
    { id: "thu", scoring_period_id: "p17", kickoff_at: "2027-01-01T01:15:00Z", status: "final" },
    { id: "sun-a", scoring_period_id: "p17", kickoff_at: "2027-01-03T18:00:00Z", status: "scheduled" },
    { id: "sun-b", scoring_period_id: "p17", kickoff_at: "2027-01-03T21:00:00Z", status: "scheduled" },
  ];
  // Still to come after this week: 2 (week 18) + 13 in the playoffs = 15, plus this week's own picks.
  const lead = (count) => played.slice(0, count).map((game) => ({ player_id: "leader", game_id: game.id, result: "win" }));
  const run = (picks, now) => [...calculatePlayoffEligibility({ players: [{ id: "leader" }, { id: "shane" }], periods, games: [...played, ...week], picks, targetPeriodId: "p17", now: new Date(now) }).eliminatedPlayerIds];

  assert.deepEqual(run(lead(17), "2026-12-31T15:00:00Z"), [], "17 behind with 2 this week, 2 next and 13 after: still a tie");
  assert.deepEqual(run(lead(18), "2026-12-31T15:00:00Z"), ["shane"]);
  // A Thursday pick that lost has used one of the week's two, so by Sunday only 1 + 15 is left.
  const lost = [...lead(17), { player_id: "shane", game_id: "thu", result: "loss" }];
  assert.deepEqual(run(lost, "2026-12-31T15:00:00Z"), [], "on the Thursday itself the whole day still counts");
  assert.deepEqual(run(lost, "2027-01-03T15:00:00Z"), ["shane"]);
});
