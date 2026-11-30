import assert from "node:assert/strict";
import test from "node:test";
import { assessSeasonIntegrity } from "../src/lib/integrity-rehearsal.js";

const period = { id: "week-1", max_picks: 2, status: "complete" };
const finalGame = { id: "game-1", scoring_period_id: "week-1", away_team_id: "away", home_team_id: "home", status: "final" };

test("passes a settled two-pick week with unique Survivor teams", () => {
  const result = assessSeasonIntegrity({
    periods: [period], games: [finalGame], lineGameIds: new Set(["game-1"]),
    picks: [{ player_id: "p1", scoring_period_id: "week-1", game_id: "game-1", selected_team_id: "away", result: "win" }],
    survivorPicks: [{ survivor_entry_id: "s1", scoring_period_id: "week-1", game_id: "game-1", selected_team_id: "home", result: "loss" }],
  });
  assert.equal(result.status, "healthy");
  assert.equal(result.checks.every((check) => check.failed === 0), true);
});

test("finds over-limit, invalid, reused, and ungraded records", () => {
  const result = assessSeasonIntegrity({
    periods: [period], games: [finalGame], lineGameIds: new Set(["game-1"]),
    picks: [
      { player_id: "p1", scoring_period_id: "week-1", game_id: "game-1", selected_team_id: "away", result: "pending" },
      { player_id: "p1", scoring_period_id: "week-1", game_id: "game-1", selected_team_id: "home", result: "win" },
      { player_id: "p1", scoring_period_id: "week-1", game_id: "game-1", selected_team_id: "away", result: "win" },
      { player_id: "p2", scoring_period_id: "wrong-week", game_id: "game-1", selected_team_id: "not-a-team", result: "win" },
    ],
    survivorPicks: [
      { survivor_entry_id: "s1", scoring_period_id: "week-1", game_id: "game-1", selected_team_id: "away", result: "pending" },
      { survivor_entry_id: "s1", scoring_period_id: "week-1", game_id: "game-1", selected_team_id: "away", result: "loss" },
    ],
  });
  assert.equal(result.status, "attention");
  assert.equal(result.checks.find((check) => check.id === "ats-limit")?.failed, 1);
  assert.equal(result.checks.find((check) => check.id === "ats-validity")?.failed, 1);
  assert.equal(result.checks.find((check) => check.id === "ats-finals")?.failed, 1);
  assert.equal(result.checks.find((check) => check.id === "survivor-reuse")?.failed, 1);
  assert.equal(result.checks.find((check) => check.id === "survivor-finals")?.failed, 1);
});

test("keeps voided disrupted-game receipts out of active limits and Survivor reuse", () => {
  const cancelledGame = {
    id: "game-cancelled",
    scoring_period_id: "week-1",
    away_team_id: "away",
    home_team_id: "home",
    status: "cancelled",
  };
  const result = assessSeasonIntegrity({
    periods: [period],
    games: [finalGame, cancelledGame],
    lineGameIds: new Set(["game-1"]),
    picks: [
      { player_id: "p1", scoring_period_id: "week-1", game_id: "game-cancelled", selected_team_id: "away", result: "void" },
      { player_id: "p1", scoring_period_id: "week-1", game_id: "game-1", selected_team_id: "away", result: "win" },
    ],
    survivorPicks: [
      { survivor_entry_id: "s1", scoring_period_id: "week-1", game_id: "game-cancelled", selected_team_id: "away", result: "void" },
      { survivor_entry_id: "s1", scoring_period_id: "week-1", game_id: "game-1", selected_team_id: "away", result: "win" },
    ],
  });
  assert.equal(result.status, "healthy");
  assert.equal(result.checks.find((check) => check.id === "ats-limit")?.failed, 0);
  assert.equal(result.checks.find((check) => check.id === "survivor-reuse")?.failed, 0);
});

test("a third pick is a limit violation unless the Commissioner gave that player an extra pick for that week", () => {
  const picks = ["away", "home", "away"].map((team, index) => ({ player_id: "p1", scoring_period_id: "week-1", game_id: `game-${index}`, selected_team_id: team, result: "pending" }));
  const games = picks.map((pick, index) => ({ id: `game-${index}`, scoring_period_id: "week-1", away_team_id: "away", home_team_id: "home", status: "scheduled" }));
  const input = { periods: [{ ...period, status: "active" }], games, lineGameIds: new Set(), picks, survivorPicks: [] };
  const limit = (result) => result.checks.find((check) => check.id === "ats-limit").failed;
  assert.equal(limit(assessSeasonIntegrity(input)), 1);
  assert.equal(limit(assessSeasonIntegrity({ ...input, allowances: [{ player_id: "p1", scoring_period_id: "week-1", extra_picks: 1 }] })), 0);
  assert.equal(limit(assessSeasonIntegrity({ ...input, allowances: [{ player_id: "p2", scoring_period_id: "week-1", extra_picks: 1 }] })), 1, "another player's extra does not count");
});
