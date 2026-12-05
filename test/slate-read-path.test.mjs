import assert from "node:assert/strict";
import test from "node:test";
import { measureRoute } from "./helpers/route-cost-harness.mjs";
import { buildPool, SCENARIOS } from "./helpers/pool-fixture.mjs";
import { seasonYearAt } from "../src/lib/season.ts";

// The real Slate read (/api/board) over the shared fake pool, in every season scenario: it never runs pool-wide upkeep while a player waits, records
// the player's visit only after answering, names who picked a game only once it has kicked off, and reads Survivor only outside the playoffs.
const viewer = { id: "p1", active: true, is_commissioner: false, show_survivor_standings: true, show_bowl_card: true, show_pool_chat: true, hide_pickem_eliminated_rows: false, hide_survivor_eliminated_rows: false };
const reads = {};
for (const scenario of Object.keys(SCENARIOS)) {
  const { tables } = buildPool({ seasonYear: seasonYearAt(new Date()), scenario });
  reads[scenario] = { tables, ...(await measureRoute({ route: "board", query: "?bootstrap=1", tables, player: viewer, rpc: { snapshot_playoff_day_eligibility: () => [{ snapshot_day: "2027-01-17" }] } })) };
}

test("a Slate read runs no pool-wide upkeep, and records the visit only after it has answered", () => {
  for (const [scenario, read] of Object.entries(reads)) {
    assert.equal(read.status, 200, scenario);
    const rpcs = Object.keys(read.byTable).filter((key) => key.startsWith("rpc:"));
    assert.deepEqual(rpcs.filter((key) => /void_disrupted_picks|eliminate_survivor/.test(key)), [], scenario);
    assert.equal(read.afterCallbacks, 1, `${scenario}: the activity write waits until after the answer`);
    assert.equal(read.byTable["update:players"], undefined, `${scenario}: nothing written while the player waits`);
  }
});

test("who picked a game is shown only once it has kicked off, though the pool has picks on the games still to come", () => {
  for (const [scenario, read] of Object.entries(reads)) {
    const body = JSON.parse(read.body);
    const now = Date.parse(body.serverTime);
    const upcoming = body.games.filter((game) => Date.parse(game.kickoffAt) > now);
    const started = body.games.filter((game) => Date.parse(game.kickoffAt) <= now);
    assert.ok(upcoming.length && started.length, `${scenario} has both`);
    assert.ok(read.tables.picks.some((pick) => upcoming.some((game) => game.id === pick.game_id)), `${scenario}: there are picks to hide`);
    for (const game of upcoming) assert.deepEqual([game.awayPickers, game.homePickers], [[], []], `${scenario}: ${game.id}`);
    assert.ok(started.some((game) => game.awayPickers.length + game.homePickers.length > 0), `${scenario}: started games do show their pickers`);
    // Nor are the other players' picks on games still to come even read: only picks on started games, plus the viewer's own.
    const startedIds = new Set(started.map((game) => game.id));
    const othersUpcoming = read.tables.picks.filter((pick) => pick.player_id !== viewer.id && upcoming.some((game) => game.id === pick.game_id)).length;
    const ceiling = read.tables.picks.filter((pick) => pick.player_id === viewer.id || startedIds.has(pick.game_id)).length;
    assert.ok(read.byTable["select:picks"].rows <= ceiling, `${scenario}: read ${read.byTable["select:picks"].rows} pick rows; the started games and the viewer's own come to ${ceiling} (${othersUpcoming} others' upcoming picks must stay unread)`);
  }
});

test("Survivor is read in the regular season and never in a playoff round", () => {
  for (const [scenario, read] of Object.entries(reads)) {
    const survivorReads = Object.keys(read.byTable).filter((key) => key.includes("survivor_"));
    if (scenario === "playoff_round") assert.deepEqual(survivorReads, [], scenario);
    else assert.ok(survivorReads.includes("select:survivor_entries"), scenario);
  }
});
