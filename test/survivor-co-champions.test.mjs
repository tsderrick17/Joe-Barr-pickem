import assert from "node:assert/strict";
import test from "node:test";
import { measureRoute } from "./helpers/route-cost-harness.mjs";
import { buildPool } from "./helpers/pool-fixture.mjs";
import { createFakeDatabase } from "./helpers/fake-pool-database.mjs";
import { seasonYearAt } from "../src/lib/season.ts";

// Two Survivor co-champions on the shared fake pool, read through the real Standings and Survivor routes and the real weekly recap: every place that
// names the Survivor champion names both, even though the season row keeps only one of them.
const year = seasonYearAt(new Date());
const coChampionPool = () => {
  const { tables } = buildPool({ seasonYear: year, scenario: "late_regular" });
  const season = tables.seasons.find((row) => row.year === year);
  season.survivor_champion_player_id = "p2";
  tables.pool_championships.push(...["p2", "p5"].map((player_id) => ({ season_id: season.id, season_year: year, pool: "survivor", player_id })));
  // A Pick'em title the same season must not be mistaken for a Survivor one.
  tables.pool_championships.push({ season_id: season.id, season_year: year, pool: "pickem", player_id: "p7" });
  return { tables, season };
};
const BOTH = "Player 02 & Player 05";
const viewer = { id: "p1", active: true, show_survivor_standings: true };

test("the Standings name both Survivor co-champions", async () => {
  const read = await measureRoute({ route: "home", tables: coChampionPool().tables, player: viewer });
  assert.equal(JSON.parse(read.body).survivorChampionName, BOTH);
});

test("the Survivor page names both co-champions", async () => {
  const read = await measureRoute({ route: "survivor", tables: coChampionPool().tables, player: viewer });
  assert.equal(JSON.parse(read.body).champion.name, BOTH);
});

test("the weekly recap names both co-champions", async () => {
  const { tables, season } = coChampionPool();
  tables.push_reminders = [{ id: "r1", source_scoring_period_id: tables.scoring_periods.filter((period) => period.season_id === season.id && period.status === "complete").at(-1).id }];
  globalThis.routeCostDb = createFakeDatabase(tables);
  const { ensureWeeklyRecapSnapshot } = await import("../src/lib/weekly-recap.ts");
  const snapshot = await ensureWeeklyRecapSnapshot("r1", null, { persist: false });
  assert.equal(snapshot.survivor.championName, BOTH);
});
