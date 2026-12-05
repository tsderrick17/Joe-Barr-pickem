import "./helpers/typescript-renderer.mjs";
import assert from "node:assert/strict";
import test from "node:test";

// The Grading dashboard's figures, worked out from rows already read.
const { gameState, ladderSummaryFrom, minutesSince, settlementFigures } = await import("../src/lib/grading-dashboard-figures.ts");
const NOW = new Date("2026-10-11T21:00:00Z");

test("a game is stale only once it is 15 minutes past kickoff with no live or final status", () => {
  const scheduled = (kickoff) => gameState({ status: "scheduled", kickoff_at: kickoff, finalized_at: null }, 0, NOW);
  assert.equal(scheduled("2026-10-11T20:46:00Z"), "scheduled");
  assert.equal(scheduled("2026-10-11T20:44:00Z"), "stale");
  assert.equal(gameState({ status: "final", kickoff_at: "2026-10-11T17:00:00Z", finalized_at: "x" }, 2, NOW), "needs_review");
  assert.equal(gameState({ status: "final", kickoff_at: "2026-10-11T17:00:00Z", finalized_at: "x" }, 0, NOW), "settled");
  assert.equal(gameState({ status: "postponed", kickoff_at: "2026-10-11T17:00:00Z", finalized_at: null }, 0, NOW), "held");
  assert.equal(minutesSince(null, NOW), null);
  assert.equal(minutesSince("2026-10-11T22:00:00Z", NOW), 0, "never negative");
});

test("settling time is minutes from kickoff to final, averaged over settled games only", () => {
  const row = (id, kickoffAt, finalizedAt) => ({ id, state: "settled", away: "A", home: "B", kickoffAt, finalizedAt });
  const rows = [row("early", "2026-10-11T17:00:00Z", "2026-10-11T20:25:00Z"), row("late", "2026-10-11T17:25:00Z", "2026-10-11T20:35:00Z"), row("night", "2026-10-12T00:20:00Z", null), { ...row("review", "2026-10-11T17:00:00Z", "2026-10-11T23:00:00Z"), state: "needs_review" }];
  const figures = settlementFigures(rows, [], [], []);
  assert.deepEqual(figures.latencyHistory.map((item) => item.minutes), [205, 190], "the unfinished game and the one still awaiting grades are left out");
  assert.deepEqual({ ...figures.settlementLatency }, { averageMinutes: 198, slowestMinutes: 205, samples: 2 });
  assert.equal(figures.previousAverage, null);
  const season = settlementFigures([], [{ id: "p", kickoff_at: "2026-10-04T17:00:00Z", finalized_at: "2026-10-04T20:00:00Z", status: "final" }],
    [{ id: "w4", display_name: "Week 4" }, { id: "w5", display_name: "Week 5" }],
    [{ id: "p", scoring_period_id: "w4", kickoff_at: "2026-10-04T17:00:00Z", finalized_at: "2026-10-04T20:00:00Z", status: "final" }]);
  assert.equal(season.previousAverage, 180);
  assert.deepEqual(season.periodLatencyHistory.map((item) => [item.id, item.averageMinutes]), [["w4", 180]], "a week with no finals is left off");
});

test("the ladder lists every check, the last with no gap after it, as shares of all finals found", () => {
  const summary = ladderSummaryFrom(new Map([[1, 3], [2, 1]]));
  assert.equal(summary.at(-1).windowMinutes, 0);
  assert.deepEqual(summary.slice(0, 2).map((item) => [item.rung, item.newFinals, item.percentage]), [[1, 3, 75], [2, 1, 25]]);
  assert.ok(ladderSummaryFrom(new Map()).every((item) => item.percentage === 0));
});
