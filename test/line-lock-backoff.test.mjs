import assert from "node:assert/strict";
import test from "node:test";
import { LINE_ASKS_PER_GAME, lineAskIsDue, lineMisses } from "../src/lib/line-lock-backoff.js";

const at = (minute) => new Date(Date.parse("2026-12-13T13:00:00Z") + minute * 60_000);

// Audit D1: a game with no line at its lock time used to cost an Odds credit every minute until kickoff.
test("a game still without a line is asked for after 1, 5, 15, then every 30 minutes", () => {
  assert.equal(lineAskIsDue(0, null, at(0)), true, "the first ask is never held back");
  assert.equal(lineAskIsDue(1, at(0).toISOString(), at(0.5)), false);
  assert.equal(lineAskIsDue(1, at(0).toISOString(), at(1)), true);
  assert.equal(lineAskIsDue(2, at(1).toISOString(), at(5)), false);
  assert.equal(lineAskIsDue(2, at(1).toISOString(), at(6)), true);
  assert.equal(lineAskIsDue(3, at(6).toISOString(), at(21)), true);
  assert.equal(lineAskIsDue(4, at(21).toISOString(), at(40)), false);
  assert.equal(lineAskIsDue(9, at(100).toISOString(), at(130)), true);
});

test("asks stop after the set number, so one game can never drain the month", () => {
  assert.equal(lineAskIsDue(LINE_ASKS_PER_GAME, at(0).toISOString(), at(600)), false);
  // A Sunday night game locked at 8 AM: 12 hours of asking costs at most the cap, not ~740 credits.
  let misses = 0, last = null;
  for (let minute = 0; minute < 12 * 60; minute++) if (lineAskIsDue(misses, last, at(minute))) { misses++; last = at(minute).toISOString(); }
  assert.equal(misses, LINE_ASKS_PER_GAME);
});

test("misses are counted from paid runs since the game's own lock time", () => {
  const games = [{ id: "g1", line_lock_at: at(0).toISOString() }, { id: "g2", line_lock_at: at(30).toISOString() }];
  const runs = [
    { completed_at: at(10).toISOString(), details: { providerRequested: true, missingGameIds: ["g1", "g2"] } },   // before g2's lock: not g2's
    { completed_at: at(35).toISOString(), details: { providerRequested: true, missingGameIds: ["g1", "g2"] } },
    { completed_at: at(36).toISOString(), details: { missingGameIds: ["g1"] } },   // no paid ask: not counted
  ];
  const seen = lineMisses(runs, games);
  assert.deepEqual(seen.get("g1"), { misses: 2, lastMissAt: at(35).toISOString() });
  assert.deepEqual(seen.get("g2"), { misses: 1, lastMissAt: at(35).toISOString() });
});
