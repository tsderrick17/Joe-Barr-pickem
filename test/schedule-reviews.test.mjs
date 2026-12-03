import test from "node:test";
import assert from "node:assert/strict";
import { describeScheduleReview, kickoffWords } from "../src/lib/schedule-reviews.js";

const teams = new Map([["a", "DAL"], ["b", "PHI"], ["c", "NYG"]]);
const weeks = new Map([["w14", "Week 14"], ["w15", "Week 15"]]);
const saved = { away_team_id: "a", home_team_id: "b", scoring_period_id: "w14", kickoff_at: "2026-12-06T18:00:00Z", status: "scheduled" };

test("a schedule review reads as the Commissioner sees it on Game day", () => {
  assert.equal(kickoffWords("2026-12-06T18:00:00Z"), "Sun, Dec 6, 1:00 PM ET");
  assert.equal(kickoffWords(null), "no time");
  assert.deepEqual(describeScheduleReview({ review_type: "timing_after_lock", saved_snapshot: saved, provider_snapshot: { ...saved, kickoff_at: "2026-12-08T01:15:00Z" } }, teams, weeks),
    { matchup: "DAL at PHI", week: "Week 14", title: "New time after its line locked", change: "Sun, Dec 6, 1:00 PM ET → Mon, Dec 7, 8:15 PM ET." });
  assert.equal(describeScheduleReview({ review_type: "scoring_period_change", saved_snapshot: saved, provider_snapshot: { ...saved, scoring_period_id: "w15", kickoff_at: "2026-12-13T18:00:00Z" } }, teams, weeks).change,
    "The schedule now puts it in Week 15, Sun, Dec 13, 1:00 PM ET; saved in Week 14.");
  assert.equal(describeScheduleReview({ review_type: "team_identity_change", saved_snapshot: saved, provider_snapshot: { ...saved, home_team_id: "c" } }, teams, weeks).change,
    "The schedule now lists DAL at NYG; saved as DAL at PHI.");
});
