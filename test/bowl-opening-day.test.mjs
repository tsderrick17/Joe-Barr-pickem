import assert from "node:assert/strict";
import test from "node:test";
import { bowlOpeningDay } from "../src/lib/bowl-opening-day.js";
import { bowlPoolLaunchAt } from "../src/lib/bowl-pool.js";
import { bowlOpeningAnnouncementAt } from "../src/lib/bowl-opening-announcement.js";
import { bowlSeason } from "../src/lib/clubhouse-feed.js";

// Owner, 2026-12-11 (24-team playoff from 2027): the Bowl Pool opens the Monday after Selection Sunday, when every matchup is known.
test("the Bowl Pool opens the Monday after Selection Sunday: the first Saturday of December + 2", () => {
  assert.deepEqual([2024, 2025, 2026, 2027, 2028].map(bowlOpeningDay), [9, 8, 7, 6, 4]);
  assert.equal(bowlPoolLaunchAt(2026), "2026-12-07T08:00:00.000Z");   // 3 AM Eastern, as before
  assert.equal(bowlPoolLaunchAt(2027), "2027-12-06T08:00:00.000Z");
  assert.equal(bowlOpeningAnnouncementAt(2027), "2027-12-06T14:00:00.000Z");   // 9 AM Eastern
});

test("the room's bowl season starts the same day", () => {
  assert.equal(bowlSeason("2027-12-06T15:00:00Z"), true);
  assert.equal(bowlSeason("2027-12-05T15:00:00Z"), false);
  assert.equal(bowlSeason("2026-12-06T15:00:00Z"), false);
  assert.equal(bowlSeason("2027-01-10T15:00:00Z"), true);
});
