import test from "node:test";
import assert from "node:assert/strict";
import { assessBowlPoolIntegrity, countMissingBowlTeamSlots } from "../src/lib/bowl-pool-integrity.js";

const games = [
  { id: "a", kickoff_at: "2026-12-15T17:30:00Z", order_index: 1, status: "scheduled", away_team_id: "away-a", home_team_id: "home-a" },
  { id: "b", kickoff_at: "2026-12-15T21:00:00Z", order_index: 2, status: "scheduled", away_team_id: "away-b", home_team_id: "home-b" },
];

test("Bowl Pool integrity accepts ordered scheduled games with teams and lines", () => {
  const result = assessBowlPoolIntegrity(games, [{ game_id: "a" }, { game_id: "b" }], new Date("2026-12-01T00:00:00Z"));
  assert.equal(result.healthy, true);
  assert.deepEqual(result.problems, []);
});

test("Bowl Pool integrity catches missing teams, duplicate order, and overdue lines", () => {
  const result = assessBowlPoolIntegrity([
    games[1],
    { ...games[0], home_team_id: null, order_index: 2 },
  ], [], new Date("2026-12-16T00:00:00Z"));
  assert.equal(result.healthy, false);
  assert.equal(result.missingLines, 2);
  assert.match(result.problems.join(" "), /missing a team/);
  assert.match(result.problems.join(" "), /Duplicate Bowl Pool order index/);
  assert.match(result.problems.join(" "), /have started without a locked line/);
});

test("games out of kickoff order are a warning to look at, not a failure of the Bowl Pool's health", () => {
  const swapped = [{ ...games[0], order_index: 2 }, { ...games[1], order_index: 1 }];
  const result = assessBowlPoolIntegrity(swapped, [{ game_id: "a" }, { game_id: "b" }], new Date("2026-12-01T00:00:00Z"));
  assert.deepEqual(result.warnings, ["Bowl Pool games are not in chronological order."]);
  assert.equal(result.healthy, true);
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(assessBowlPoolIntegrity(games, [], new Date("2026-12-01T00:00:00Z")).warnings, []);
});

test("Bowl Pool integrity allows a postponed game without requiring a line", () => {
  const result = assessBowlPoolIntegrity([{ ...games[0], status: "postponed" }], [], new Date("2026-12-16T00:00:00Z"));
  assert.equal(result.healthy, true);
});

test("Bowl readiness counts each missing team slot rather than incomplete games", () => {
  assert.equal(countMissingBowlTeamSlots([
    { ...games[0], away_team_id: null, home_team_id: null },
    { ...games[1], away_team_id: "away-b", home_team_id: null },
  ]), 3);
});

test("a bowl still without a line an hour after its lock time is flagged before kickoff, named by bowl and date, and clears once a line is set", () => {
  const frisco = { id: "f", bowl_name: "Frisco Bowl", kickoff_at: "2026-12-19T17:30:00Z", line_lock_at: "2026-12-19T13:00:00Z", order_index: 1, status: "scheduled", away_team_id: "mem", home_team_id: "tol" };
  const at = (now, lines = [], game = frisco) => assessBowlPoolIntegrity([game], lines, new Date(now));
  assert.equal(at("2026-12-19T13:59:00Z").healthy, true, "the hourly sync still has time to lock ESPN's line");
  assert.deepEqual(at("2026-12-19T14:00:00Z").issues, [{ kind: "lock", message: "Frisco Bowl (Dec 19) has passed the line lock with no line. Set it under Bowl Pool → Lines to set before kickoff." }]);
  assert.equal(at("2026-12-19T14:00:00Z", [{ game_id: "f" }]).healthy, true, "a line set by hand clears it");
  assert.deepEqual(at("2026-12-19T17:30:00Z").issues.map((issue) => issue.kind), ["line"], "at kickoff it becomes the started-without-a-line alert");
  assert.equal(at("2026-12-19T15:00:00Z", [], { ...frisco, status: "postponed" }).healthy, true);
});
