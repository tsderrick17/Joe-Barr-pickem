import "./helpers/typescript-renderer.mjs";
import assert from "node:assert/strict";
import test from "node:test";
const { reminderTemplates } = await import("../src/lib/reminder-templates.ts");

// Playoff dress rehearsal (2026-12-03): the playoff recap goes out after every game day (Wild Card Saturday, Sunday and Monday, and so on to
// the Super Bowl), so its wording must be true on any of them: not "the round is final" after Saturday, not "good luck in the next round"
// after the Super Bowl. The champion's congratulations and the day's eliminations are added lines of their own.
test("the playoff day recap's wording is true after any game day, the Super Bowl included", () => {
  const recap = reminderTemplates.find((template) => template.id === "playoff_day_recap");
  assert.ok(recap);
  assert.match(recap.body, /^Today's playoff games are final/);
  assert.doesNotMatch(recap.body, /round is final|next round/i);
});
