import assert from "node:assert/strict";
import test from "node:test";
import { CONFIRM_AFTER_MS, decideDisruption, findEspnGame, parseScoreboard, readEspnScoreboard, scoreboardDays } from "../src/lib/nfl-espn-status.js";
import { prepareAtsReplacements } from "../src/lib/slate-submission.js";

const event = (away, home, date, name) => ({ date, competitions: [{ date, status: { type: { name } }, competitors: [{ homeAway: "away", team: { abbreviation: away } }, { homeAway: "home", team: { abbreviation: home } }] }] });

test("ESPN's scoreboard is read in the pool's abbreviations and words (Washington is WAS, not WSH)", () => {
  const games = parseScoreboard({ events: [event("WSH", "DAL", "2026-12-06T18:00Z", "STATUS_POSTPONED"), event("BUF", "CIN", "2026-12-07T01:20Z", "STATUS_CANCELED"), event("KC", "LV", "2026-12-06T21:25Z", "STATUS_SCHEDULED"), { junk: true }] });
  assert.deepEqual(games, [
    { away: "WAS", home: "DAL", kickoffAt: "2026-12-06T18:00:00.000Z", status: "postponed" },
    { away: "BUF", home: "CIN", kickoffAt: "2026-12-07T01:20:00.000Z", status: "cancelled" },
    { away: "KC", home: "LV", kickoffAt: "2026-12-06T21:25:00.000Z", status: "scheduled" },
  ]);
  assert.equal(findEspnGame(games, { away: "WAS", home: "DAL", kickoffAt: "2026-12-06T18:00:00Z" })?.status, "postponed");
  assert.equal(findEspnGame(games, { away: "DAL", home: "WAS", kickoffAt: "2026-12-06T18:00:00Z" }), null);   // home and away must match
  // Eastern days, each one: Sunday 1 PM to Monday night (Tuesday in UTC) is Sunday and Monday.
  assert.deepEqual(scoreboardDays(["2026-12-06T18:00:00Z", "2026-12-08T01:15:00Z"]), ["20261206", "20261207"]);
  assert.deepEqual(scoreboardDays(["2026-12-11T01:15:00Z"]), ["20261210"]);
  assert.deepEqual(scoreboardDays([]), []);
});

const now = new Date("2026-12-06T19:00:00Z");
const ago = (ms) => new Date(now.getTime() - ms).toISOString();
const game = { status: "scheduled", kickoffAt: "2026-12-06T18:00:00.000Z", gameweekKey: "2026-12-01" };

test("ESPN must say postponed twice, at least ten minutes apart, before anything is recorded", () => {
  const espn = { status: "postponed", kickoffAt: game.kickoffAt };
  assert.deepEqual(decideDisruption({ game, espn, seen: null, now }), { type: "seen", status: "postponed", kickoffAt: game.kickoffAt });
  assert.equal(decideDisruption({ game, espn, seen: { ...espn, at: ago(CONFIRM_AFTER_MS - 1000) }, now }), null);   // too soon: wait
  assert.deepEqual(decideDisruption({ game, espn, seen: { ...espn, at: ago(CONFIRM_AFTER_MS) }, now }), { type: "record", status: "postponed" });
  assert.deepEqual(decideDisruption({ game, espn: { status: "cancelled", kickoffAt: game.kickoffAt }, seen: { status: "cancelled", kickoffAt: game.kickoffAt, at: ago(CONFIRM_AFTER_MS) }, now }), { type: "record", status: "cancelled" });
  // Something different the second time starts the count again.
  assert.deepEqual(decideDisruption({ game, espn: { status: "cancelled", kickoffAt: game.kickoffAt }, seen: { ...espn, at: ago(CONFIRM_AFTER_MS) }, now }), { type: "seen", status: "cancelled", kickoffAt: game.kickoffAt });
});

test("a postponed game with a new kickoff is put back on the schedule when it is in the same pool week, and moved when it is a later week", () => {
  const postponed = { ...game, status: "postponed" };
  const tuesday = { status: "scheduled", kickoffAt: "2026-12-08T01:00:00.000Z" };   // Monday night Eastern: the same pool week (Tue Dec 1 to Mon Dec 7)
  assert.deepEqual(decideDisruption({ game: postponed, espn: tuesday, seen: { ...tuesday, at: ago(CONFIRM_AFTER_MS) }, now }), { type: "reschedule", kickoffAt: tuesday.kickoffAt });
  const nextWeek = { status: "scheduled", kickoffAt: "2026-12-10T01:15:00.000Z" };
  assert.deepEqual(decideDisruption({ game: postponed, espn: nextWeek, seen: { ...nextWeek, at: ago(CONFIRM_AFTER_MS) }, now }), { type: "moved", kickoffAt: nextWeek.kickoffAt });
  assert.equal(decideDisruption({ game: postponed, espn: { status: "postponed", kickoffAt: game.kickoffAt }, seen: null, now }), null);   // already recorded
});

test("a final, cancelled or unmatched game is never touched", () => {
  const espn = { status: "postponed", kickoffAt: game.kickoffAt };
  for (const status of ["final", "cancelled", "no_contest"]) assert.equal(decideDisruption({ game: { ...game, status }, espn, seen: { ...espn, at: ago(CONFIRM_AFTER_MS) }, now }), null);
  assert.equal(decideDisruption({ game, espn: null, seen: null, now }), null);
});

const games = [
  { id: "post", away_team_id: "was", home_team_id: "dal", kickoff_at: "2026-12-06T18:00:00Z", status: "postponed" },
  { id: "late", away_team_id: "kc", home_team_id: "lv", kickoff_at: "2026-12-07T01:20:00Z", status: "scheduled" },
  { id: "done", away_team_id: "nyg", home_team_id: "phi", kickoff_at: "2026-12-06T18:00:00Z", status: "live" },
];
const saveAt = new Date("2026-12-06T20:00:00Z");

test("a pick on a postponed game stays open after its kickoff: it may stay, or be swapped for a game not yet kicked off; nobody newly picks it", () => {
  const existingPicks = [{ game_id: "post", selected_team_id: "was" }];
  const kept = prepareAtsReplacements({ selections: [{ gameId: "post", teamId: "was" }, { gameId: "late", teamId: "kc" }], existingPicks, games, now: saveAt });
  assert.deepEqual(kept, { replacements: [{ game_id: "post", selected_team_id: "was" }, { game_id: "late", selected_team_id: "kc" }] });   // sent back, so the save keeps it
  const swapped = prepareAtsReplacements({ selections: [{ gameId: "late", teamId: "lv" }], existingPicks, games, now: saveAt });
  assert.deepEqual(swapped, { replacements: [{ game_id: "late", selected_team_id: "lv" }] });
  assert.match(prepareAtsReplacements({ selections: [{ gameId: "post", teamId: "dal" }], existingPicks, games, now: saveAt }).error, /postponed/);   // not the other side
  assert.match(prepareAtsReplacements({ selections: [{ gameId: "post", teamId: "was" }], existingPicks: [], games, now: saveAt }).error, /postponed/);   // not a new pick
  assert.match(prepareAtsReplacements({ selections: [{ gameId: "done", teamId: "nyg" }], existingPicks, games, now: saveAt }).error, /already started/);   // the usual lock elsewhere
});

// ESPN stopped answering a range of dates (December 2026: 400 "Failed to get events endpoint", 428 warnings a week), so each day is read on
// its own and the days joined, each game once; a day ESPN refuses still fails the read, so the warning stays honest.
test("ESPN's scoreboard is read a day at a time and joined, each game once", async () => {
  const asked = [];
  const read = async (url) => {
    const day = new URL(url).searchParams.get("dates");
    asked.push(day);
    return { ok: true, json: async () => ({ events: day === "20261206" ? [{ id: "1" }, { id: "2" }] : [{ id: "2" }, { id: "3" }] }) };
  };
  const board = await readEspnScoreboard(["2026-12-06T18:00:00Z", "2026-12-08T01:15:00Z"], read);
  assert.deepEqual(asked.sort(), ["20261206", "20261207"]);
  assert.deepEqual(board.events.map((event) => event.id), ["1", "2", "3"]);
  await assert.rejects(readEspnScoreboard(["2026-12-06T18:00:00Z"], async () => ({ ok: false, status: 400 })), /answered 400 for 20261206/);
});
