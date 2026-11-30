import test from "node:test";
import assert from "node:assert/strict";
import { boardViewSupported, coverMargin, realBoardView } from "../src/lib/board-view.js";
import { homeResponse } from "./visual/standings-fixtures.mjs";
import { boardResponse } from "./visual/slate-fixtures.mjs";

const reads = (scenario = "upcoming-picked") => ({ home: homeResponse("regular-in"), board: boardResponse(scenario) });

test("the board is the week's standings by wins, with the viewer's own picks from the Slate and others' covered picks still covered", () => {
  const view = realBoardView(reads());
  const you = view.rows.find((row) => row.you);
  assert.equal(you.name, "Tyler");
  assert.deepEqual(you.slats.map((slat) => slat.team), ["LAR", "TEN"]);   // from the Slate's own read of the viewer's picks, in kickoff order
  const hidden = view.rows.find((row) => row.name === "Ron");
  assert.deepEqual(hidden.slats.map((slat) => [slat.hidden, slat.team]), [[true, null], [true, null]]);   // never a team for a covered pick
  assert.ok(view.rows.every((row, index) => index === 0 || view.rows[index - 1].wins >= row.wins));
});

test("a player with fewer picks than the week allows has empty slots, never a made-up pick", () => {
  const reading = reads("upcoming-no-survivor");
  const view = realBoardView(reading);
  assert.equal(view.rows.find((row) => row.you).slats[1], null);
  assert.equal(view.mine.picks.length, 1);
});

test("the ticket's teams: a kicked-off game is locked, a team used in an earlier week is not free, this week's own Survivor pick still is", () => {
  const view = realBoardView(reads("live-mixed-locks-survivor"));
  const lockedGame = view.games.find((game) => game.kickedOff);
  assert.ok(lockedGame, "a game has kicked off");
  assert.equal(view.survivor.teams[lockedGame.away].free, false);
  assert.equal(view.survivor.teams[lockedGame.away].locked, true);
  const openGame = view.games.find((game) => !game.kickedOff);
  const used = Object.entries(view.survivor.teams).filter(([, team]) => team.used).map(([abbr]) => abbr);
  for (const abbr of used) assert.equal(view.survivor.teams[abbr].free, false);
  assert.ok(openGame);
});

test("Survivor: the viewer's own pick and an eliminated viewer", () => {
  assert.deepEqual(realBoardView(reads("upcoming-picked")).rows.find((row) => row.you).survivor.kind, "pick");
  assert.equal(realBoardView(reads("upcoming-unpicked")).rows.find((row) => row.you).survivor.kind, "owed");
  const out = realBoardView(reads("upcoming-no-survivor"));   // the fixture's "hidden" scenario is an eliminated viewer
  assert.equal(out.survivor.out, true);
  assert.equal(out.rows.find((row) => row.you).survivor.kind, "out");
  assert.equal(out.survivor.playing, false);
});

test("the new board covers a regular week (one or two picks) and a playoff round (a pick for every game)", () => {
  assert.equal(boardViewSupported(homeResponse("regular-in"), boardResponse("upcoming-picked")), true);
  assert.equal(boardViewSupported(homeResponse("playoff-wildcard"), boardResponse("playoff-upcoming")), true);
  // A regular week with more than two picks is not a shape the board knows.
  assert.equal(boardViewSupported({ ...homeResponse("regular-in"), maxPicks: 6 }, boardResponse("playoff-six-picks")), false);
  assert.equal(boardViewSupported(homeResponse("regular-in"), { ...boardResponse("upcoming-picked"), games: [] }), false);
});

const playoffReads = (homeScenario = "playoff-wildcard", boardScenario = "playoff-upcoming") => ({ home: homeResponse(homeScenario), board: boardResponse(boardScenario) });

test("a playoff round is a pick for every game: one column a game, your picks under their own games, no Survivor", () => {
  const view = realBoardView(playoffReads("playoff-wildcard", "playoff-six-picks"));
  assert.equal(view.maxPicks, view.games.length);
  assert.equal(view.showSurvivor, false);
  assert.equal(view.survivor.playing, false);
  const you = view.rows.find((row) => row.you);
  // Each of your picks sits under the game it belongs to.
  view.games.forEach((game, index) => { const slat = you.slats[index]; if (slat) assert.ok([game.away, game.home].includes(slat.team)); });
  assert.equal(you.slats.filter(Boolean).length, 6);
});

test("with two of six picks in, the others are owed in their own games' columns", () => {
  const view = realBoardView(playoffReads());
  const you = view.rows.find((row) => row.you);
  assert.equal(you.slats.length, view.games.length);
  assert.equal(you.slats.filter(Boolean).length, 2);
  assert.equal(view.canPick, true);
});

test("the playoff race: the leader, how far back each player is, and who is out or forfeited", () => {
  const view = realBoardView(playoffReads());
  assert.ok(view.playoff);
  const top = Math.max(...view.rows.map((row) => row.wins));
  assert.equal(view.playoff.leaderWins, top);
  for (const row of view.rows) {
    if (row.out || row.forfeited) assert.equal(row.back, null);
    else assert.equal(row.back, top - row.wins);
  }
  assert.ok(view.rows.some((row) => row.out));
  assert.ok(view.rows.some((row) => row.forfeited));
  assert.equal(view.playoff.you.forfeitAvailable, true);
  // A regular week has no race.
  assert.equal(realBoardView(reads()).playoff, null);
});

test("out of the race or forfeited, the ticket closes and Forfeit is gone", () => {
  const out = realBoardView(playoffReads("playoff-viewer-out", "playoff-eliminated"));
  assert.equal(out.canPick, false);
  assert.equal(out.playoff.you.out, true);
  assert.equal(out.playoff.you.forfeitAvailable, false);
  const gone = realBoardView(playoffReads("playoff-viewer-forfeited", "playoff-forfeited"));
  assert.equal(gone.canPick, false);
  assert.equal(gone.playoff.you.forfeited, true);
});

test("another player's hidden playoff pick sits under a game that kicks off when it does, and never names a team", () => {
  const home = homeResponse("playoff-wildcard");
  const board = boardResponse("playoff-upcoming");
  const kickoff = [...board.games].sort((a, b) => Date.parse(a.kickoffAt) - Date.parse(b.kickoffAt))[3].kickoffAt;
  const rows = home.rows.map((row, index) => (index === 1 ? { ...row, picks: [{ label: null, abbreviation: null, isHidden: true, resultMark: "", kickoffAt: kickoff }] } : row));
  const view = realBoardView({ home: { ...home, rows }, board });
  const row = view.rows.find((item) => item.id === home.rows[1].id);
  const at = row.slats.findIndex(Boolean);
  assert.equal(Date.parse(view.games[at] && board.games.find((game) => game.id === view.games[at].id).kickoffAt), Date.parse(kickoff));
  assert.deepEqual(row.slats[at], { hidden: true, team: null, line: null, result: null });
});

test("a finished week or the off-season cannot be picked in", () => {
  assert.equal(realBoardView(reads("upcoming-picked")).canPick, true);
  assert.equal(realBoardView(reads("complete-survivor")).canPick, false);
  assert.equal(realBoardView({ home: { ...homeResponse("regular-in"), seasonPhase: "off_season" }, board: boardResponse("upcoming-picked") }).canPick, false);
});

test("once every pick is in and its game has kicked off, there is nothing to change: no ticket", () => {
  const raw = boardResponse("live-mixed-locks-survivor");
  const now = Date.parse(raw.serverTime);
  const started = raw.games.filter((game) => game.status !== "scheduled" || Date.parse(game.kickoffAt) <= now);
  const waiting = raw.games.filter((game) => !started.includes(game));
  assert.ok(started.length >= 3 && waiting.length >= 1, "the fixture has games both kicked off and still to come");
  const pickOf = (game) => ({ gameId: game.id, teamId: game.awayTeamId });
  const survivorOf = (game) => ({ game_id: game.id, selected_team_id: game.homeTeamId });
  const view = (myPicks, survivorGame) => realBoardView({ home: homeResponse("regular-in"), board: { ...raw, myPicks, survivor: { ...raw.survivor, status: "active", pick: survivorOf(survivorGame), usedTeamIds: [] } } });
  assert.equal(view([pickOf(started[0]), pickOf(started[1])], started[2]).canPick, false, "two picks and the Survivor team, all kicked off");
  assert.equal(view([pickOf(started[0]), pickOf(waiting[0])], started[2]).canPick, true, "a pick still to kick off can change");
  assert.equal(view([pickOf(started[0]), pickOf(started[1])], waiting[0]).canPick, true, "the Survivor team still to kick off can change");
  assert.equal(view([pickOf(started[0])], started[2]).canPick, true, "a pick still owed");
});

test("another week's board is read from the Slate: a player's picks are the ones named under each team, their wins are that week's, and it is a look back only", () => {
  const full = boardResponse("complete-survivor");   // week 5 is the default; every game in this read is over
  // A player picks two games a week: the fixture names Dana under more, so keep her first two (a third would be an extra pick, below).
  let named2 = 0;
  const raw = { ...full, games: full.games.map((game) => {
    if (!game.awayPickers.includes("Dana") && !game.homePickers.includes("Dana")) return game;
    named2 += 1;
    return named2 <= 2 ? game : { ...game, awayPickers: game.awayPickers.filter((name) => name !== "Dana"), homePickers: game.homePickers.filter((name) => name !== "Dana") };
  }) };
  const view = realBoardView({ home: homeResponse("regular-in"), board: raw }, { weekId: "week-3" });
  assert.equal(view.week, "WEEK 3"); assert.equal(view.status, "FINAL"); assert.equal(view.weekId, "week-3");
  assert.equal(view.canPick, false, "another week is never picked in from the board");
  assert.equal(view.showSurvivor, false);
  const named = (name) => raw.games.flatMap((game) => [game.awayPickers.includes(name) ? game.awayTeamAbbreviation : null, game.homePickers.includes(name) ? game.homeTeamAbbreviation : null]).filter(Boolean);
  const dana = view.rows.find((row) => row.name === "Dana");
  assert.deepEqual(dana.slats.map((slat) => slat.team), named("Dana"));
  assert.equal(view.columns, 2, "an ordinary week has the week's two Pick columns");
  assert.equal(view.rows.find((row) => row.name === "Rick").slats.every((slat) => slat === null), true, "a player named nowhere has no picks that week");
  const wins = view.rows.map((row) => row.wins);
  assert.deepEqual(wins, [...wins].sort((a, b) => b - a), "the board is in order of that week's wins");
  // The default week is untouched, and the weeks to choose from are the regular season's, as far as the pool has opened them.
  const current = realBoardView({ home: homeResponse("regular-in"), board: raw });
  assert.equal(current.weekId, "week-5");
  assert.deepEqual(current.weeks.map((week) => week.id), ["week-1", "week-2", "week-3", "week-4", "week-5"]);
});

test("another week's board is the pool as it stood then: each player's wins added up through that week, in that order, not that week's own wins", () => {
  const raw = boardResponse("complete-survivor");
  const home = homeResponse("regular-in");
  const totals = Object.fromEntries(home.rows.map((row, index) => [row.id, 40 - index * 3]));   // the first row leads on the running totals
  const view = realBoardView({ home, board: raw }, { weekId: "week-3", totals });
  assert.deepEqual(view.rows.map((row) => row.wins), home.rows.map((_, index) => 40 - index * 3));
  assert.equal(view.rows[0].id, home.rows[0].id);
  // A player missing from the totals has no wins yet; the current week's board never uses them.
  const sparse = realBoardView({ home, board: raw }, { weekId: "week-3", totals: { [home.rows[2].id]: 7 } });
  assert.equal(sparse.rows[0].wins, 7); assert.equal(sparse.rows[1].wins, 0);
  assert.deepEqual(realBoardView({ home, board: raw }, { totals }).rows.map((row) => row.wins), realBoardView({ home, board: raw }).rows.map((row) => row.wins));
});

test("Pool action: a game to come, or one the pool has a pick in; a finished game nobody picked is All games only", () => {
  const raw = boardResponse("live-mixed-locks-survivor");
  const bare = { ...raw, games: raw.games.map((game, index) => (index === 0 ? { ...game, awayPickers: [], homePickers: [] } : game)) };
  const view = realBoardView({ home: homeResponse("regular-in"), board: { ...bare, showPoolAction: true } });
  assert.equal(view.poolAction, true);
  assert.equal(view.games[0].kickedOff, true); assert.equal(view.games[0].action, false);
  assert.equal(view.games.filter((game) => !game.kickedOff).every((game) => game.action), true);
  assert.equal(view.games[1].action, true, "a game that has started with a pick in it is pool action");
});

test("the week the pick is sent for is the Slate's own default week", () => {
  const view = realBoardView(reads());
  assert.ok(view.weekId);
  assert.equal(view.weekId, boardResponse("upcoming-picked").bootstrap.weeks.find((week) => week.status === "active" || week.status === "upcoming").id);
});

test("a final game carries each side's score and how far it finished past its line; a game not final carries none", () => {
  const final = realBoardView(reads("complete-survivor")).games[0];
  const [a, b] = [final.results[final.away], final.results[final.home]];
  assert.equal(a.score, 17);
  assert.equal(b.score, 14);
  assert.equal(a.margin, 0.5);    // the 2.5-point favourite won by 3
  assert.equal(b.margin, -0.5);
  const live = realBoardView(reads("upcoming-picked")).games[0];
  assert.deepEqual([live.results[live.away].score, live.results[live.away].margin], [null, null]);
});

test("each side carries the players who took it, as the Slate names them once the game has kicked off", () => {
  const raw = boardResponse("complete-survivor");
  const view = realBoardView(reads("complete-survivor"));
  const first = raw.games[0];
  assert.deepEqual(view.games[0].results[first.awayTeamAbbreviation].pickers, first.awayPickers);
  assert.deepEqual(view.games[0].results[first.homeTeamAbbreviation].pickers, first.homePickers);
  assert.ok(first.awayPickers.length > 0, "the fixture names someone");
  const upcoming = realBoardView(reads("upcoming-picked"));
  assert.deepEqual(upcoming.games.flatMap((game) => Object.values(game.results).flatMap((result) => result.pickers)), [], "nobody is named before a game kicks off");
});

test("a push is a margin of zero, and a game with no line has no margin", () => {
  assert.equal(coverMargin(20, 17, "-3"), 0);
  assert.equal(coverMargin(20, 20, "PK"), 0);
  assert.equal(coverMargin(20, 17, "—"), null);
  assert.equal(coverMargin(null, 17, "-3"), null);
});

test("the Survivor winner is called out for the week after being crowned, then the column goes (the link stays with the Big Board)", () => {
  const crowned = { ...homeResponse("regular-in"), survivorComplete: true, survivorChampionPlayerId: "p2", survivorChampionName: "Zac" };
  const board = boardResponse("upcoming-picked");
  const day = 86_400_000;
  const soon = realBoardView({ home: { ...crowned, survivorCrownedAt: new Date(Date.parse(board.serverTime) - 3 * day).toISOString() }, board });
  assert.equal(soon.champion, "Zac");
  assert.equal(soon.showSurvivor, true);
  const later = realBoardView({ home: { ...crowned, survivorCrownedAt: new Date(Date.parse(board.serverTime) - 20 * day).toISOString() }, board });
  assert.equal(later.champion, null);
  assert.equal(later.championId, null);
  assert.equal(later.showSurvivor, false);
});

test("a game abroad carries its place for the ticket's pin; a game at home has none", () => {
  const reading = reads();
  reading.board = { ...reading.board, games: reading.board.games.map((game, index) => (index === 1 ? { ...game, venueCity: "London", venueCountry: "England" } : game)) };
  const view = realBoardView(reading);
  assert.equal(view.games[1].venue, "London, England");
  assert.equal(view.games[0].venue, null);
});

test("an earlier season is only ever looked back on: even its last week (the one it opens on) has no ticket, no Survivor to play, and every week of it to choose", () => {
  const board = boardResponse("upcoming-picked");
  const past = { ...board, bootstrap: { ...board.bootstrap, weeks: board.bootstrap.weeks.map((week) => ({ ...week, status: "complete" })) } };
  const last = past.bootstrap.weeks.filter((week) => week.period_type === "regular").at(-1);
  const view = realBoardView({ home: homeResponse("regular-in"), board: past }, { weekId: last.id, totals: {}, past: true });
  assert.equal(view.canPick, false);
  assert.equal(view.survivor.playing, false);
  assert.equal(view.showSurvivor, false);
  assert.equal(view.weekId, last.id);
  assert.equal(view.status, "FINAL");
  assert.equal(view.weeks.length, past.bootstrap.weeks.filter((week) => week.period_type === "regular" && week.max_picks <= 2).length);
  // The same reads as this season's default week, without `past`, would still offer the ticket: `past` is what closes it.
  const current = realBoardView({ home: homeResponse("regular-in"), board }, {});
  assert.equal(current.canPick, true);
});

test("an extra pick from the Commissioner adds a Pick column for the whole board, only that player may fill it, and it is never owed", () => {
  const plain = realBoardView(reads("upcoming-picked"));
  assert.deepEqual([plain.maxPicks, plain.pickLimit, plain.columns], [2, 2, 2]);
  assert.ok(plain.rows.every((row) => row.slots === 2 && row.slats.length === 2), "an ordinary week has no extra column");

  const viewer = plain.rows.find((row) => row.you);
  const ron = plain.rows.find((row) => row.name === "Ron");
  const home = { ...homeResponse("regular-in"), extraPicks: { [viewer.id]: 1 } };
  const view = realBoardView({ home, board: boardResponse("upcoming-picked") });
  assert.deepEqual([view.maxPicks, view.pickLimit, view.columns], [2, 3, 3], "the week still owes two; you may make three; the board draws three columns");
  const mine = view.rows.find((row) => row.you);
  assert.equal(mine.slots, 3);
  assert.equal(mine.slats.length, 3);
  assert.equal(mine.slats[2], null, "the extra place is empty until it is picked");
  const other = view.rows.find((row) => row.id === ron.id);
  assert.equal(other.slots, 2, "another player has no third place");
  assert.equal(other.slats.length, 3, "padded so every row has the same cells");
  assert.equal(other.slats[2], null);
  assert.equal(view.canPick, true);
  assert.equal(view.mine.picks.length, 2, "nothing is owed for an extra pick");
});

test("an extra pick keeps the ticket open after the two owed picks are in, and ends with the games", () => {
  const home = { ...homeResponse("regular-in") };
  const base = realBoardView({ home, board: boardResponse("upcoming-picked") });
  assert.equal(base.mine.picks.length, 2);
  const viewerId = base.rows.find((row) => row.you).id;
  const board = boardResponse("upcoming-picked");
  const withExtra = realBoardView({ home: { ...home, extraPicks: { [viewerId]: 2 } }, board });
  assert.equal(withExtra.pickLimit, 4);
  assert.equal(withExtra.canPick, true);
  // Another week's board is a look back: extras are only ever for the week in play.
  const back = realBoardView({ home: { ...home, extraPicks: { [viewerId]: 2 } }, board }, { weekId: "week-3" });
  assert.equal(back.pickLimit, 2);
  assert.equal(back.columns, 2);
});

test("another week's board shows a third pick a player made with an extra, and the other players get an empty third cell", () => {
  const full = boardResponse("complete-survivor");
  let seen = 0;
  const raw = { ...full, games: full.games.map((game) => {
    if (!game.awayPickers.includes("Dana") && !game.homePickers.includes("Dana")) return game;
    seen += 1;
    return seen <= 3 ? game : { ...game, awayPickers: game.awayPickers.filter((name) => name !== "Dana"), homePickers: game.homePickers.filter((name) => name !== "Dana") };
  }) };
  const view = realBoardView({ home: homeResponse("regular-in"), board: raw }, { weekId: "week-3" });
  assert.equal(view.columns, 3);
  const dana = view.rows.find((row) => row.name === "Dana");
  assert.deepEqual([dana.slots, dana.slats.filter(Boolean).length], [3, 3]);
  const rick = view.rows.find((row) => row.name === "Rick");
  assert.deepEqual([rick.slots, rick.slats.length], [2, 3], "a player with two places has nothing in the third");
});
