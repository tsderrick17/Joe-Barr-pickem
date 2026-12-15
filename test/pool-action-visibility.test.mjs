import assert from "node:assert/strict";
import test from "node:test";
import { onlyPublicPickRows, shouldShowPoolActionMatchup } from "../src/lib/pool-action-visibility.js";

const now = "2026-09-13T18:00:00.000Z";

test("Pool Action keeps future games and selected started games", () => {
  assert.equal(shouldShowPoolActionMatchup({ kickoffAt: "2026-09-13T20:00:00.000Z", now, hasSelections: false }), true);
  assert.equal(shouldShowPoolActionMatchup({ kickoffAt: "2026-09-13T17:00:00.000Z", now, hasSelections: true }), true);
  assert.equal(shouldShowPoolActionMatchup({ kickoffAt: "2026-09-13T17:00:00.000Z", now, hasSelections: false }), false);
});

test("public reveal images omit players without a revealed selection", () => {
  assert.deepEqual(onlyPublicPickRows([
    { name: "Tyler", wins: 1, picks: ["IND"] },
    { name: "Gary", wins: 2, picks: [] },
  ]), [{ name: "Tyler", wins: 1, picks: ["IND"] }]);
});

// The drawn-for-real check (a player with no revealed pick leaves every public-pick image unchanged) is in email-artwork-baseline.test.mjs,
// beside the other email picture checks, so each picture is drawn once.
