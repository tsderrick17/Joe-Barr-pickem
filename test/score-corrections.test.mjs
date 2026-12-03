import assert from "node:assert/strict";
import test from "node:test";
import { changesLine, composeCorrectionAlert, correctionChanges, findEspnFinal, parseEspnFinals } from "../src/lib/score-corrections.js";

const event = (away, home, awayScore, homeScore, name = "STATUS_FINAL", completed = true) => ({
  date: "2026-11-30T18:00Z",
  competitions: [{ date: "2026-11-30T18:00Z", status: { type: { name, completed } }, competitors: [
    { homeAway: "away", score: String(awayScore), team: { abbreviation: away } },
    { homeAway: "home", score: String(homeScore), team: { abbreviation: home } },
  ] }],
});

test("ESPN finals are read with both scores and the pool's abbreviations; unfinished games are left out", () => {
  const finals = parseEspnFinals({ events: [event("WSH", "DAL", 20, 27), event("BUF", "KC", 10, 3, "STATUS_IN_PROGRESS", false), event("NYJ", "MIA", 17, 20, "STATUS_FINAL_OVERTIME")] });
  assert.deepEqual(finals.map((game) => [game.away, game.home, game.awayScore, game.homeScore]), [["WAS", "DAL", 20, 27], ["NYJ", "MIA", 17, 20]]);
  assert.equal(findEspnFinal(finals, { away: "WAS", home: "DAL", kickoffAt: "2026-11-30T21:00:00Z" })?.homeScore, 27);
  assert.equal(findEspnFinal(finals, { away: "WAS", home: "DAL", kickoffAt: "2026-12-07T18:00:00Z" }), null, "a different week's meeting is not this game");
  assert.deepEqual(parseEspnFinals({}), []);
});

test("a corrected final lists every Pick'em and Survivor pick whose result flips, and leaves void picks alone", () => {
  const changes = correctionChanges({
    awayTeamId: "gb", homeTeamId: "tb", favoriteTeamId: "tb", lockedSpread: 3.5, awayScore: 24, homeScore: 23,
    picks: [
      { player: "Zac", selectedTeamId: "gb", result: "win" },     // GB +3.5 still covers at 24-23: unchanged, not listed
      { player: "Connor", selectedTeamId: "tb", result: "win" },   // TB -3.5 no longer covers at 24-23: win -> loss
      { player: "Amy", selectedTeamId: "tb", result: "void" },
    ],
    survivorPicks: [{ player: "Connor", selectedTeamId: "tb", result: "win" }, { player: "Zac", selectedTeamId: "gb", result: "win" }],
  });
  assert.deepEqual(changes, [
    { player: "Connor", pool: "Pick'em", from: "win", to: "loss" },
    { player: "Connor", pool: "Survivor", from: "win", to: "loss" },
  ]);
});

test("a push is a loss and a Survivor tie is a loss, as in grading", () => {
  const changes = correctionChanges({
    awayTeamId: "a", homeTeamId: "h", favoriteTeamId: "h", lockedSpread: 3, awayScore: 20, homeScore: 23,
    picks: [{ player: "P", selectedTeamId: "h", result: "win" }, { player: "Q", selectedTeamId: "a", result: "win" }],
    survivorPicks: [],
  });
  assert.deepEqual(changes.map((change) => [change.player, change.to]), [["P", "loss"], ["Q", "loss"]]);
  const tie = correctionChanges({ awayTeamId: "a", homeTeamId: "h", favoriteTeamId: "h", lockedSpread: 1, awayScore: 20, homeScore: 20, picks: [], survivorPicks: [{ player: "S", selectedTeamId: "h", result: "win" }] });
  assert.deepEqual(tie, [{ player: "S", pool: "Survivor", from: "win", to: "loss" }]);
});

test("the alert says old vs new, what changes, and that nothing happens without the Commissioner", () => {
  assert.equal(changesLine([]), "It changes no pick's result.");
  const alert = composeCorrectionAlert([{ matchup: "GB at TB", week: "Week 13", saved: "24–20", espn: "24–23", changes: [{ player: "Connor", pool: "Pick'em", from: "win", to: "loss" }] }]);
  assert.equal(alert.verdict, "ESPN changed the final of GB at TB");
  assert.deepEqual(alert.lines, [
    "GB at TB (Week 13): saved 24–20, ESPN now 24–23.",
    "It changes 1 pick: Connor (Pick'em) win → loss.",
    "Nothing changes until you choose: Apply or Keep as is, on Game day.",
  ]);
  assert.equal(alert.pushBody, "GB at TB 24–20 → 24–23. Apply or keep it on Game day.");
  assert.equal(composeCorrectionAlert([{ matchup: "A", week: "", saved: "1–0", espn: "2–0", changes: [] }, { matchup: "B", week: "", saved: "1–0", espn: "2–0", changes: [] }]).verdict, "ESPN changed 2 final scores");
});
