import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { describeBowlChange } from "../src/lib/bowl-schedule-change.js";

const base = { reason: null, detected_at: "2026-12-03T00:45:00Z", bowlName: "Frisco" };

test("a kickoff move names the bowl and the old and new times", () => {
  const card = describeBowlChange({ ...base, old_kickoff_at: "2026-12-16T17:00:00Z", new_kickoff_at: "2026-12-17T00:30:00Z", oldAway: "Memphis", newAway: "Memphis", oldHome: "Toledo", newHome: "Toledo" });
  assert.equal(card.title, "Dec 16, 12:00 PM → Dec 16, 7:30 PM");
  assert.equal(card.sub, "Frisco · kickoff moved by ESPN");
});

test("a replaced team says who it is now and who it was, never 1:30 PM → 1:30 PM", () => {
  const card = describeBowlChange({ ...base, old_kickoff_at: "2026-12-22T18:30:00Z", new_kickoff_at: "2026-12-22T18:30:00Z", oldAway: "Troy", newAway: "Troy", oldHome: "Ohio", newHome: "Buffalo" });
  assert.equal(card.title, "Now Troy at Buffalo");
  assert.equal(card.sub, "Frisco · was Troy at Ohio, changed by ESPN");
});

test("a move with new teams says both", () => {
  const card = describeBowlChange({ ...base, old_kickoff_at: "2026-12-16T17:00:00Z", new_kickoff_at: "2026-12-16T20:00:00Z", oldAway: "Troy", newAway: "Army", oldHome: null, newHome: null });
  assert.equal(card.sub, "Frisco · kickoff moved, now Army at Team TBD (was Troy at Team TBD)");
});

test("an automatic note keeps its own words, and an old row with nothing to show still reads plainly", () => {
  assert.deepEqual(describeBowlChange({ ...base, reason: "Snow Bowl was cancelled automatically.", old_kickoff_at: null, new_kickoff_at: null }), { title: "Snow Bowl was cancelled automatically.", sub: "Frisco · from ESPN" });
  assert.deepEqual(describeBowlChange({ ...base, bowlName: null, old_kickoff_at: "2026-12-22T18:30:00Z", new_kickoff_at: "2026-12-22T18:30:00Z" }), { title: "Updated by ESPN", sub: "A bowl" });
});

test("the database logs a kickoff move or a replaced team, but not a Team TBD filled in, and clears a fill-in already waiting", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261203010000_bowl_team_fill_needs_no_review.sql", import.meta.url), "utf8");
  assert.match(sql, /old\.kickoff_at is distinct from new\.kickoff_at/);
  assert.match(sql, /old\.away_team_id is not null and old\.away_team_id is distinct from new\.away_team_id/);
  assert.match(sql, /old\.home_team_id is not null and old\.home_team_id is distinct from new\.home_team_id/);
  assert.match(sql, /update public\.bowl_pool_schedule_changes\s+set reviewed_at = now\(\)/);
});
