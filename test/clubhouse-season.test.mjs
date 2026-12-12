import test from "node:test";
import assert from "node:assert/strict";
import { clubhouseFeed } from "../src/lib/clubhouse-feed.js";
import { dayLabel, seasonChampions, seasonMoment } from "../src/lib/clubhouse-season.js";

const rows = [
  { id: "g", firstName: "Gary", wins: 14, trophies: ["'26-27 Pick'em Champion", "'25-26 Bowl Pool Champion"] },
  { id: "w", firstName: "Walt", wins: 10, trophies: ["'26 Survivor Champion"] },
  { id: "c", firstName: "Connor", wins: 11, trophies: ["'26-27 Bowl Pool Co-Champion"] },
  { id: "z", firstName: "Zac", wins: 9, trophies: ["'26-27 Bowl Pool Co-Champion"] },
];
const offHome = { seasonPhase: "off_season", seasonYear: 2026, isPlayoff: true, week: "Super Bowl", weekStatus: "complete", maxPicks: 1, serverTime: "2027-02-20T18:00:00Z", rows, survivorRows: [], survivorAvailable: false, survivorChampionName: "Walt" };
const preHome = { seasonPhase: "in_season", seasonYear: 2027, isPlayoff: false, week: "Week 1", weekStatus: "upcoming", maxPicks: 2, serverTime: "2027-08-12T18:00:00Z", rows: rows.map((row) => ({ ...row, wins: 0 })), survivorRows: [], survivorAvailable: true };
const empty = { serverTime: "2027-08-12T18:00:00Z", games: [], myPicks: [], survivor: { available: true, status: "active", pick: null } };

test("the season's champions come from the titles already on the Standings, this season's only, co-champions together", () => {
  assert.deepEqual(seasonChampions(offHome, 2026), [
    { pool: "Pick'em", names: ["Gary"] },
    { pool: "Survivor", names: ["Walt"] },
    { pool: "Bowl Pool", names: ["Connor", "Zac"] },
  ]);
  assert.deepEqual(seasonChampions({ ...offHome, rows: [] }, 2026), [{ pool: "Survivor", names: ["Walt"] }]);
});

test("the off-season's ticket is the season's final: the champions, and its stub opens the Trophy Room", () => {
  const { feed, ticket } = clubhouseFeed({ home: offHome, board: { ...empty, serverTime: offHome.serverTime } });
  assert.deepEqual(ticket.title, { week: "2026 season", name: "FINAL" });
  assert.deepEqual(ticket.places.map((place) => [place.label, place.note, place.champion]), [["Gary", "PICK'EM", true], ["Walt", "SURVIVOR", true], ["Connor & Zac", "BOWL POOL", true]]);
  assert.equal(ticket.open, "trophies");
  assert.deepEqual([ticket.stub, ticket.action], ["TROPHY", "ROOM"]);
  assert.equal(feed.season.phase, "off");
  assert.equal(feed.news.board, "2026 final · Gary won");
  assert.equal(feed.news.survivor, "Walt won 2026");
});

test("the preseason before the schedule: a ticket of places waiting, the board on Week 1", () => {
  const { feed, ticket } = clubhouseFeed({ home: preHome, board: empty });
  assert.deepEqual(ticket.title, { week: "2027 · Week 1", name: "YOUR TICKET" });
  assert.deepEqual(ticket.places.map((place) => [place.label, place.note, place.state]), [["Pick 1", "SOON", "off"], ["Pick 2", "SOON", "off"], ["Survivor", "SOON", "off"]]);
  assert.deepEqual(ticket.status, { label: "Opens", text: "Soon" });
  assert.deepEqual(feed.season, { phase: "pre", year: 2027, kickoff: null, champion: null });
  assert.equal(feed.news.board, "2027 · Week 1 soon");
});

test("the preseason once the schedule is in: the week's own ticket under the new season's heading, the kickoff day on the board", () => {
  const game = { id: "k", awayTeamId: "bal", homeTeamId: "kc", awayTeamAbbreviation: "BAL", homeTeamAbbreviation: "KC", favoriteTeamId: "kc", officialSpread: 3, kickoffAt: "2027-09-10T00:20:00Z", status: "scheduled", awayResult: null, homeResult: null };
  const { feed, ticket } = clubhouseFeed({ home: preHome, board: { ...empty, games: [game] } });
  assert.equal(dayLabel(game.kickoffAt), "Thu Sep 9");
  assert.equal(feed.season.kickoff, "Thu Sep 9");
  assert.deepEqual(ticket.title, { week: "2027 · Week 1", name: "YOUR TICKET" });
  assert.equal(ticket.places[0].note, "Open");
  assert.equal(ticket.action, "PICK");
});

test("in season the room is as it always is", () => {
  assert.equal(seasonMoment({ home: { ...preHome, week: "Week 2" }, board: empty }), null);
  assert.equal(seasonMoment({ home: { ...preHome, weekStatus: "active" }, board: empty }), null);
  const { feed, ticket } = clubhouseFeed({ home: { ...preHome, week: "Week 5", weekStatus: "active" }, board: empty });
  assert.equal(feed.season, undefined);
  assert.equal(ticket, null);
});
