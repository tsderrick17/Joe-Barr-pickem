import test from "node:test";
import assert from "node:assert/strict";
import { buildGroupStats, weeklyStreaks } from "../src/lib/group-stats.js";

const players = [{ id: "ann", first_name: "Ann" }, { id: "bob", first_name: "Bob" }];
const seasons = [{ id: "s25", year: 2025 }, { id: "s26", year: 2026 }];
const week = (season, order, status = "complete", type = "regular", max = 2) => ({ id: `${season}-w${order}`, season_id: season, display_order: order, period_type: type, status, max_picks: max });
const periods = [week("s25", 1), week("s25", 2), week("s25", 3), week("s26", 1), week("s26", 2), week("s26", 3, "active"), week("s26", 20, "complete", "playoff", 6)];

// two games every week, "fav" is a 3-point favorite at home against "dog"
let n = 0;
const games = [], lines = [], picks = [];
const game = (periodId, score = [27, 20], extra = {}) => {
  const id = `g${n++}`;
  games.push({ id, home_team_id: "fav", away_team_id: "dog", home_score: score[0], away_score: score[1], is_neutral_site: false, ...extra });
  lines.push({ game_id: id, favorite_team_id: "fav", locked_spread: 3 });
  return id;
};
const pick = (player, periodId, gameId, team, result) => picks.push({ id: `p${n++}`, player_id: player, game_id: gameId, scoring_period_id: periodId, selected_team_id: team, result });

// 2025: Ann sweeps w1, goes 1-1 in w2, sweeps w3. Bob: donut w1, then picks only one game in w2 (wins it = 1-1), sweeps w3
for (const [order, annResults, bobResults] of [[1, ["win", "win"], ["loss", "loss"]], [2, ["win", "loss"], ["win"]], [3, ["win", "win"], ["win", "win"]]]) {
  const periodId = `s25-w${order}`;
  const g1 = game(periodId), g2 = game(periodId);
  annResults.forEach((result, i) => pick("ann", periodId, i ? g2 : g1, result === "win" ? "fav" : "dog", result));
  bobResults.forEach((result, i) => pick("bob", periodId, i ? g2 : g1, result === "win" ? "fav" : "dog", result));
}
// 2026: w1 Ann sweeps again (her streak carries from 2025), Bob sweeps; w2 Ann has a voided pick (left out), Bob is 1-1; w3 is still active (not counted)
{
  const g1 = game("s26-w1"), g2 = game("s26-w1");
  pick("ann", "s26-w1", g1, "fav", "win"); pick("ann", "s26-w1", g2, "fav", "win"); pick("bob", "s26-w1", g1, "fav", "win"); pick("bob", "s26-w1", g2, "fav", "win");
  const h1 = game("s26-w2"), h2 = game("s26-w2");
  pick("ann", "s26-w2", h1, "fav", "void"); pick("ann", "s26-w2", h2, "fav", "win"); pick("bob", "s26-w2", h1, "fav", "win"); pick("bob", "s26-w2", h2, "dog", "loss");
  const a1 = game("s26-w3"); pick("ann", "s26-w3", a1, "fav", "pending");
}
const stats = buildGroupStats({ players, seasons, periods, games, lines, picks });

test("weekly records: a missed pick is a loss, a voided week is left out, unfinished weeks are not counted", () => {
  // Ann: 2-0, 1-1, 2-0, 2-0, (void week skipped). Bob: 0-2, 1-1 (one pick made), 2-0, 2-0, 1-1.
  assert.deepEqual(stats.weeks, { total: 9, donut: 1, split: 3, sweep: 5 });
});

test("a streak carries from one season into the next, and a skipped week neither breaks nor extends it", () => {
  const streaks = weeklyStreaks({ seasons, periods, picks });
  const ann = streaks.get("ann"), bob = streaks.get("bob");
  assert.equal(ann.sweeps.longest, 2, "2025 w3 and 2026 w1 are consecutive counted weeks for Ann");
  assert.equal(ann.sweeps.current, 2, "her void week is skipped, so the run is still alive");
  assert.deepEqual(ann.sweeps.endedAt, { seasonYear: 2026, week: 1 });
  assert.equal(bob.sweeps.longest, 2); assert.equal(bob.sweeps.current, 0, "Bob's last counted week was 1-1");
  assert.equal(ann.noDonut.longest, 4); assert.equal(ann.noDonut.current, 4);
  assert.equal(bob.noDonut.longest, 4, "Bob went 4 weeks without a donut after his week-1 donut"); assert.equal(bob.noDonut.current, 4);
  assert.equal("streaks" in stats, false, "the league has no streak boards: the streaks are per player");
});

test("the group record counts every graded pick, and the splits add up", () => {
  assert.equal(stats.record.wins + stats.record.losses, stats.graded);
  assert.equal(stats.record.wins, 14); assert.equal(stats.record.losses, 4);
  const { favorite, underdog } = stats.splits.side;
  assert.equal(favorite.picks + underdog.picks, stats.graded);
  assert.equal(underdog.picks, 4); assert.equal(underdog.wins, 0, "a 7-point home win is a cover for the favorite only");
  assert.ok(Math.abs(favorite.share + underdog.share - 1) < 1e-9);
  assert.equal(stats.splits.venue.home.picks + stats.splits.venue.away.picks + stats.splits.venue.international.picks, stats.graded);
  assert.equal("neutral" in stats.splits.venue, false, "there is no neutral-site row");
  assert.deepEqual(stats.bySeason.map((season) => season.seasonYear), [2026, 2025]);
});

test("this season: the splits and the five-team lists from the newest season's graded picks alone, for the league and each player", () => {
  const withTeams = buildGroupStats({ players, seasons, periods, games, lines, picks, teams: [{ id: "fav", full_name: "Favorites", abbreviation: "FAV" }, { id: "dog", full_name: "Dogs", abbreviation: "DOG" }] });
  const season = withTeams.thisSeason;
  assert.equal(season.seasonYear, 2026);
  // 2026: Ann 3 graded wins (a void and a pending pick do not count), Bob 3 wins and a loss on the underdog.
  assert.deepEqual([season.splits.side.favorite.wins, season.splits.side.favorite.losses, season.splits.side.underdog.wins, season.splits.side.underdog.losses], [6, 0, 0, 1]);
  assert.deepEqual(season.teams.map((team) => [team.teamId, team.picks]), [["fav", 6], ["dog", 1]]);
  assert.ok(withTeams.splits.side.favorite.picks > season.splits.side.favorite.picks, "all-time still counts 2025");
  const bob = withTeams.players.find((player) => player.playerId === "bob").thisSeason;
  assert.deepEqual([bob.splits.side.favorite.wins, bob.splits.side.underdog.losses], [3, 1]);
  assert.equal("record" in season, false, "only the two tables switch");
  const none = buildGroupStats({ players: [], seasons: [], periods: [], games: [], lines: [], picks: [] }).thisSeason;
  assert.equal(none.seasonYear, null); assert.deepEqual(none.teams, []);
});

test("net pts add up how far each graded pick landed past (+) or short of (-) its number, for the league, a season and a player", () => {
  // 27-20 with the favorite giving 3: a favorite pick lands +4, an underdog pick -4. 14 favorite wins, 4 underdog losses.
  assert.equal(stats.record.net, 14 * 4 - 4 * 4);
  assert.equal(stats.bySeason.reduce((sum, season) => sum + season.net, 0), stats.record.net);
  const ann = stats.players.find((player) => player.playerId === "ann");
  assert.equal(ann.record.net, (ann.record.wins - ann.record.losses) * 4);
});

test("a pick that lands exactly on the number is a push, graded as a loss, and tallied", () => {
  const g = "push-game";
  const withPush = buildGroupStats({
    players, seasons, periods,
    games: [{ id: g, home_team_id: "fav", away_team_id: "dog", home_score: 23, away_score: 20, is_neutral_site: true }],
    lines: [{ game_id: g, favorite_team_id: "fav", locked_spread: 3 }],
    picks: [{ id: "x", player_id: "ann", game_id: g, scoring_period_id: "s25-w1", selected_team_id: "fav", result: "loss" }],
  });
  assert.equal(withPush.record.pushes, 1); assert.equal(withPush.record.pushedGames, 1); assert.equal(withPush.record.pushShare, 1);
  assert.equal(withPush.record.losses, 1);
  assert.equal(withPush.splits.venue.home.picks + withPush.splits.venue.away.picks, 1, "a game flagged neutral is still the home or the road team: the pick was the home team");
  assert.equal(withPush.splits.venue.home.picks, 1);
});

test("a pick'em game (spread 0) is left out of favorites and underdogs, and an international game is its own line, never home or away", () => {
  // The pool's PK convention names the home team as the line's "favorite" at a spread of 0, so the home pick must not read as the favorite.
  const pickemGames = [
    { id: "pk1", home_team_id: "fav", away_team_id: "dog", home_score: 24, away_score: 20 },
    { id: "pk2", home_team_id: "fav", away_team_id: "dog", home_score: 17, away_score: 21 },
    { id: "pk3", home_team_id: "fav", away_team_id: "dog", home_score: 20, away_score: 27 },
  ];
  const pickemLines = pickemGames.map((item) => ({ game_id: item.id, favorite_team_id: "fav", locked_spread: 0 }));
  const pickemPicks = [
    { id: "q1", player_id: "ann", game_id: "pk1", scoring_period_id: "s26-w1", selected_team_id: "fav", result: "win" },
    { id: "q2", player_id: "ann", game_id: "pk2", scoring_period_id: "s26-w1", selected_team_id: "dog", result: "win" },
    { id: "q3", player_id: "ann", game_id: "pk3", scoring_period_id: "s26-w1", selected_team_id: "fav", result: "loss" },
  ];
  const only = buildGroupStats({ players, seasons, periods, games: pickemGames, lines: pickemLines, picks: pickemPicks });
  const { favorite, underdog } = only.splits.side;
  assert.deepEqual([favorite.picks, underdog.picks], [0, 0]);
  assert.equal("pickem" in only.splits.side, false, "there is no Pick'em row");
  assert.equal(only.splits.venue.home.picks + only.splits.venue.away.picks, 3, "home and away still count every pick");

  // Mixed with ordinary lines, the three shares add up to the whole.
  const mixed = buildGroupStats({ players, seasons, periods, games: [...games, ...pickemGames], lines: [...lines, ...pickemLines], picks: [...picks, ...pickemPicks] });
  const side = mixed.splits.side;
  assert.equal(side.favorite.picks + side.underdog.picks, stats.graded, "the ordinary lines count exactly as before");
  assert.ok(Math.abs(side.favorite.share + side.underdog.share - 1) < 1e-9, "favorites and underdogs make the whole");

  // An international game: neither home nor away, whichever side was picked.
  const abroad = { id: "lon", home_team_id: "fav", away_team_id: "dog", home_score: 27, away_score: 13, is_international: true };
  const abroadPicks = [
    { id: "l1", player_id: "ann", game_id: "lon", scoring_period_id: "s26-w1", selected_team_id: "fav", result: "win" },
    { id: "l2", player_id: "bob", game_id: "lon", scoring_period_id: "s26-w1", selected_team_id: "dog", result: "loss" },
  ];
  const withAbroad = buildGroupStats({ players, seasons, periods, games: [...games, abroad], lines: [...lines, { game_id: "lon", favorite_team_id: "fav", locked_spread: 3 }], picks: [...picks, ...abroadPicks] });
  const venue = withAbroad.splits.venue;
  assert.deepEqual([venue.international.wins, venue.international.losses], [1, 1]);
  assert.equal(venue.home.picks, stats.splits.venue.home.picks, "home is unchanged");
  assert.equal(venue.away.picks, stats.splits.venue.away.picks, "away is unchanged");
  assert.ok(Math.abs(venue.home.share + venue.away.share + venue.international.share - 1) < 1e-9);
  assert.equal(withAbroad.splits.side.favorite.picks, stats.splits.side.favorite.picks + 1, "an international game still has a favorite and an underdog");
});

test("no data gives empty, safe numbers", () => {
  const empty = buildGroupStats({ players: [], seasons: [], periods: [], games: [], lines: [], picks: [] });
  assert.equal(empty.record.hitRate, null); assert.equal(empty.weeks.total, 0); assert.deepEqual(empty.players, []);
});

test("each player gets their own full set, and the players add up to the group", () => {
  assert.deepEqual(stats.players.map((player) => player.name), ["Ann", "Bob"], "sorted by name");
  const [ann, bob] = stats.players;
  assert.equal(ann.record.wins + bob.record.wins, stats.record.wins);
  assert.equal(ann.record.losses + bob.record.losses, stats.record.losses);
  assert.deepEqual(ann.weeks, { total: 4, donut: 0, split: 1, sweep: 3 });
  assert.deepEqual(bob.weeks, { total: 5, donut: 1, split: 2, sweep: 2 });
  assert.equal(ann.weeks.total + bob.weeks.total, stats.weeks.total);
  assert.equal("streaks" in ann, false, "the streaks are the Trophy Room's, not part of a player's performance set");
  assert.equal(ann.splits.side.favorite.picks + ann.splits.side.underdog.picks, ann.graded);
  assert.deepEqual(ann.bySeason.map((season) => season.seasonYear), [2026, 2025]);
});

test("a player with no graded pick and no completed week is left out, and a former player keeps a name", () => {
  const out = buildGroupStats({
    players: [{ id: "ann", first_name: "Ann" }], seasons, periods,
    games: [{ id: "x", home_team_id: "fav", away_team_id: "dog", home_score: 27, away_score: 20, is_neutral_site: false }],
    lines: [{ game_id: "x", favorite_team_id: "fav", locked_spread: 3 }],
    picks: [
      { id: "1", player_id: "ann", game_id: "x", scoring_period_id: "s26-w3", selected_team_id: "fav", result: "pending" },
      { id: "2", player_id: "gone", game_id: "x", scoring_period_id: "s26-w1", selected_team_id: "fav", result: "win" },
    ],
  });
  assert.deepEqual(out.players.map((player) => player.name), ["Former player"], "Ann only has a pending pick");
});

test("the most picked teams: how often each was taken, and how it did, for the group and for each player", () => {
  const withTeams = buildGroupStats({ players, seasons, periods, games, lines, picks, teams: [{ id: "fav", full_name: "Favorites", abbreviation: "FAV" }, { id: "dog", full_name: "Dogs", abbreviation: "DOG" }] });
  assert.equal(withTeams.mostPicked.teamId, "fav");
  assert.equal(withTeams.mostPicked.name, "Favorites");
  assert.equal(withTeams.mostPicked.picks, 14, "fav was taken 14 of the 18 graded picks");
  assert.equal(withTeams.mostPicked.wins, 14);
  assert.ok(Math.abs(withTeams.mostPicked.share - 14 / 18) < 1e-9);
  assert.deepEqual(withTeams.teams.map((team) => team.teamId), ["fav", "dog"]);
  assert.equal(withTeams.teams.reduce((sum, team) => sum + team.picks, 0), withTeams.graded);
  const [ann, bob] = withTeams.players;
  assert.equal(ann.mostPicked.teamId, "fav");
  assert.equal(ann.teams.reduce((sum, team) => sum + team.picks, 0), ann.graded);
  assert.equal(bob.teams.find((team) => team.teamId === "dog").picks, 3, "Bob took the underdog three times");
  assert.equal(ann.teams.find((team) => team.teamId === "dog").picks, 1, "and Ann once");
});

test("the five teams with the best hit rate come beside the five most picked, ties going to the team picked more often", () => {
  const withTeams = buildGroupStats({
    players, seasons, periods,
    games: [{ id: "a", home_team_id: "x", away_team_id: "y", home_score: 20, away_score: 10 }, { id: "b", home_team_id: "z", away_team_id: "w", home_score: 20, away_score: 10 }],
    lines: [{ game_id: "a", favorite_team_id: "x", locked_spread: 3 }, { game_id: "b", favorite_team_id: "z", locked_spread: 3 }],
    picks: [
      { id: "1", player_id: "ann", game_id: "a", scoring_period_id: "s25-w1", selected_team_id: "x", result: "win" },
      { id: "2", player_id: "bob", game_id: "a", scoring_period_id: "s25-w1", selected_team_id: "x", result: "win" },
      { id: "3", player_id: "ann", game_id: "b", scoring_period_id: "s25-w1", selected_team_id: "z", result: "win" },
      { id: "4", player_id: "bob", game_id: "a", scoring_period_id: "s25-w1", selected_team_id: "y", result: "loss" },
      { id: "5", player_id: "bob", game_id: "b", scoring_period_id: "s25-w1", selected_team_id: "w", result: "loss" },
    ],
    teams: [{ id: "x", full_name: "X", abbreviation: "X" }, { id: "y", full_name: "Y", abbreviation: "Y" }, { id: "z", full_name: "Z", abbreviation: "Z" }, { id: "w", full_name: "W", abbreviation: "W" }],
  });
  assert.deepEqual(withTeams.teamsByHitRate.map((team) => team.teamId), ["x", "z", "w", "y"], "x is 2-0, z is 1-0, then the two 0-1 teams by name");
  assert.deepEqual(withTeams.teams.map((team) => team.teamId), ["x", "w", "y", "z"], "the most picked list is unchanged: x twice, then the rest by name");
  assert.ok(withTeams.players.every((player) => player.teamsByHitRate.length === player.teams.length), "each player gets both lists");
  // The same table turned over: the least picked (ties by name) and the lowest hit rate (ties to the team picked more often, then by name).
  assert.deepEqual(withTeams.teamsLeastPicked.map((team) => team.teamId), ["w", "y", "z", "x"], "three teams picked once (by name), then x picked twice");
  assert.deepEqual(withTeams.teamsByLowestHitRate.map((team) => team.teamId), ["w", "y", "x", "z"], "the two 0-1 teams by name, then x (2-0, picked more) ahead of z (1-0)");
  assert.ok(withTeams.players.every((player) => player.teamsLeastPicked.length === player.teams.length && player.teamsByLowestHitRate.length === player.teams.length), "each player gets the lowest lists too");
  assert.deepEqual(buildGroupStats({ players: [], seasons: [], periods: [], games: [], lines: [], picks: [] }).teamsLeastPicked, []);
  // Only five come back, even when more teams were picked.
  const many = buildGroupStats({
    players, seasons, periods,
    games: Array.from({ length: 7 }, (_, i) => ({ id: `m${i}`, home_team_id: `t${i}`, away_team_id: "opp", home_score: 20, away_score: 10 })),
    lines: Array.from({ length: 7 }, (_, i) => ({ game_id: `m${i}`, favorite_team_id: `t${i}`, locked_spread: 3 })),
    picks: Array.from({ length: 7 }, (_, i) => ({ id: `mp${i}`, player_id: "ann", game_id: `m${i}`, scoring_period_id: "s25-w1", selected_team_id: `t${i}`, result: i < 3 ? "win" : "loss" })),
  });
  assert.equal(many.teamsLeastPicked.length, 5);
  assert.equal(many.teamsByLowestHitRate.length, 5);
  assert.deepEqual(many.teamsByLowestHitRate.map((team) => team.hitRate), [0, 0, 0, 0, 1], "the four 0-1 teams come first, then one of the 1-0 teams");
  assert.deepEqual(buildGroupStats({ players: [], seasons: [], periods: [], games: [], lines: [], picks: [] }).teamsByHitRate, []);
});

test("the faded teams are the other side of each pick, with the picks' own record, in the same four lists, all-time and this season", () => {
  const stats = buildGroupStats({
    players, seasons, periods,
    games: [{ id: "a", home_team_id: "x", away_team_id: "y", home_score: 20, away_score: 10 }, { id: "b", home_team_id: "z", away_team_id: "w", home_score: 20, away_score: 10 }],
    lines: [{ game_id: "a", favorite_team_id: "x", locked_spread: 3 }, { game_id: "b", favorite_team_id: "z", locked_spread: 3 }],
    picks: [
      { id: "1", player_id: "ann", game_id: "a", scoring_period_id: "s25-w1", selected_team_id: "x", result: "win" },    // fades y, and it paid off
      { id: "2", player_id: "bob", game_id: "a", scoring_period_id: "s25-w1", selected_team_id: "x", result: "win" },    // fades y again
      { id: "3", player_id: "ann", game_id: "b", scoring_period_id: "s25-w1", selected_team_id: "w", result: "loss" },   // fades z, and it did not
      { id: "4", player_id: "bob", game_id: "b", scoring_period_id: "s25-w1", selected_team_id: "z", result: "pending" }, // not graded: not counted
    ],
    teams: [{ id: "x", full_name: "X", abbreviation: "X" }, { id: "y", full_name: "Y", abbreviation: "Y" }, { id: "z", full_name: "Z", abbreviation: "Z" }, { id: "w", full_name: "W", abbreviation: "W" }],
  });
  assert.deepEqual(stats.faded.teams.map(({ teamId, wins, losses, share }) => [teamId, wins, losses, Number(share.toFixed(3))]), [["y", 2, 0, 0.667], ["z", 0, 1, 0.333]], "y faded twice (2-0), z once (0-1), share of the graded picks");
  assert.deepEqual(stats.faded.teamsLeastPicked.map((team) => team.teamId), ["z", "y"]);
  assert.deepEqual(stats.faded.teamsByHitRate.map((team) => team.teamId), ["y", "z"]);
  assert.deepEqual(stats.faded.teamsByLowestHitRate.map((team) => team.teamId), ["z", "y"]);
  assert.deepEqual(stats.players.find((player) => player.playerId === "bob").faded.teams.map((team) => team.teamId), ["y"], "each player has their own");
  assert.ok(stats.thisSeason.faded, "the This season switch has the faded lists too");
  assert.deepEqual(buildGroupStats({ players: [], seasons: [], periods: [], games: [], lines: [], picks: [] }).faded.teams, []);
});

test("a team missing from the list still counts, under a plain name, and nobody with no graded picks has a most picked team", () => {
  assert.equal(stats.mostPicked.name, "Unknown team");
  const empty = buildGroupStats({ players: [], seasons: [], periods: [], games: [], lines: [], picks: [] });
  assert.equal(empty.mostPicked, null);
  assert.deepEqual(empty.teams, []);
});

test("weekly streaks (what the Trophy Room sends)", () => {
  const streaks = weeklyStreaks({ seasons, periods, picks });
  assert.deepEqual(streaks.get("ann").sweeps, { longest: 2, current: 2, endedAt: { seasonYear: 2026, week: 1 }, total: 3 });
  assert.equal(streaks.has("nobody"), false);
});


test("when teams tie for the most picks it says how many, and a single leader says one", () => {
  assert.equal(stats.mostPickedTied, 1, "one team was taken most");
  const even = buildGroupStats({
    players, seasons, periods,
    games: [{ id: "a", home_team_id: "x", away_team_id: "y", home_score: 20, away_score: 10 }, { id: "b", home_team_id: "z", away_team_id: "w", home_score: 20, away_score: 10 }],
    lines: [{ game_id: "a", favorite_team_id: "x", locked_spread: 3 }, { game_id: "b", favorite_team_id: "z", locked_spread: 3 }],
    picks: [
      { id: "1", player_id: "ann", game_id: "a", scoring_period_id: "s25-w1", selected_team_id: "x", result: "win" },
      { id: "2", player_id: "ann", game_id: "b", scoring_period_id: "s25-w1", selected_team_id: "z", result: "win" },
      { id: "3", player_id: "bob", game_id: "a", scoring_period_id: "s25-w1", selected_team_id: "y", result: "loss" },
    ],
  });
  assert.equal(even.mostPickedTied, 3, "x, y and z were each picked once");
  assert.equal(even.mostPicked.picks, 1);
  assert.equal(buildGroupStats({ players: [], seasons: [], periods: [], games: [], lines: [], picks: [] }).mostPickedTied, 0);
});

test("a week counts for the streaks once every game in it is final, without waiting for the week to be marked complete", async () => {
  const { settledPeriods } = await import("../src/lib/group-stats.js");
  const games = [
    { scoring_period_id: "a", status: "final" }, { scoring_period_id: "a", status: "final" },
    { scoring_period_id: "b", status: "final" }, { scoring_period_id: "b", status: "scheduled" },
    { scoring_period_id: "c", status: "final" }, { scoring_period_id: "c", status: "postponed" },
    { scoring_period_id: "d", status: "cancelled" },
  ];
  assert.deepEqual([...settledPeriods(games)].sort(), ["a", "c"], "b still has a game to play; d has nothing playable; a postponed game does not hold a week open");
  // an active (not yet complete) week counts for everyone when it is settled: Ann made one pick and it won, so the week is 1-1
  const active = [week("s26", 1, "active")];
  const own = [{ id: "x1", player_id: "ann", game_id: game("s26-w1"), scoring_period_id: "s26-w1", selected_team_id: "fav", result: "win" }];
  const without = weeklyStreaks({ seasons, periods: active, picks: own });
  const withSettled = weeklyStreaks({ seasons, periods: active, picks: own, settledPeriodIds: new Set(["s26-w1"]) });
  assert.deepEqual([without.get("ann").sweeps.total, without.get("ann").sweeps.current, without.get("ann").noDonut.current], [0, 0, 1], "an unfinished week with one pick graded is not a counted week (the second pick could still be made), but its win already makes it shutout free");
  assert.deepEqual([withSettled.get("ann").sweeps.total, withSettled.get("ann").noDonut.longest], [0, 1]);
});

test("the perfect-week streak also counts every 2-0 week the player has had, not just the longest run", async () => {
  const { weeklyStreaks } = await import("../src/lib/group-stats.js");
  const seasons = [{ id: "s1", year: 2026 }];
  const periods = [1, 2, 3, 4].map((week) => ({ id: `w${week}`, season_id: "s1", display_order: week, period_type: "regular", status: "complete", max_picks: 2 }));
  const picks = [];
  // ann: 2-0, 2-0, 1-1, 2-0 (three perfect weeks, the longest run two); bob: never 2-0
  const wins = { ann: [2, 2, 1, 2], bob: [1, 0, 1, 1] };
  for (const [player, perWeek] of Object.entries(wins)) perWeek.forEach((won, index) => { for (let pick = 0; pick < 2; pick += 1) picks.push({ id: `${player}-${index}-${pick}`, player_id: player, scoring_period_id: `w${index + 1}`, game_id: `g${index}-${pick}`, result: pick < won ? "win" : "loss" }); });
  const streaks = weeklyStreaks({ seasons, periods, picks });
  assert.equal(streaks.get("ann").sweeps.total, 3);
  assert.equal(streaks.get("ann").sweeps.longest, 2);
  assert.equal(streaks.get("bob").sweeps.total, 0);
});

test("a week still being played counts for a player once both of their own picks are graded, not only when the whole week is final", () => {
  const seasons = [{ id: "s1", year: 2026 }];
  const periods = [
    { id: "w1", season_id: "s1", display_order: 1, period_type: "regular", status: "complete", max_picks: 2 },
    { id: "w2", season_id: "s1", display_order: 2, period_type: "regular", status: "active", max_picks: 2 },
  ];
  const own = (player, period, results) => results.map((result, index) => ({ id: `${player}-${period}-${index}`, player_id: player, scoring_period_id: period, game_id: `${period}-${index}`, selected_team_id: "fav", result }));
  const picks = [
    ...own("ann", "w1", ["win", "win"]), ...own("ann", "w2", ["win", "win"]),      // 2-0 and 2-0: the second is already certain
    ...own("bob", "w1", ["loss", "loss"]), ...own("bob", "w2", ["win", "pending"]), // Bob's week is not decided yet
    ...own("cat", "w2", ["loss"]),                                                 // one graded pick and one not made (it could still be made)
    ...own("dan", "w1", ["win", "win"]), ...own("dan", "w2", ["win", "loss"]),     // 1-1: decided, and not a donut
    ...own("eve", "w1", ["win", "win"]), ...own("eve", "w2", ["loss", "loss"]),    // 0-2: decided, and it ends her perfect run
  ];
  const mid = weeklyStreaks({ seasons, periods, picks });
  assert.deepEqual(mid.get("ann").sweeps, { longest: 2, current: 2, endedAt: { seasonYear: 2026, week: 2 }, total: 2 }, "Ann's decided 2-0 week counts now");
  assert.equal(mid.get("bob").sweeps.total, 0); assert.deepEqual([mid.get("bob").noDonut.current, mid.get("bob").noDonut.longest], [1, 1], "Bob's 0-2 week 1 stands; his week 2 win already makes it shutout free, though the pending pick keeps it out of the counted weeks");
  assert.equal(mid.has("cat"), false, "a week with a pick still to be graded or made is not counted yet");
  assert.deepEqual([mid.get("dan").sweeps.total, mid.get("dan").sweeps.current, mid.get("dan").noDonut.current], [1, 0, 2], "a 1-1 week extends the shutout-free streak and ends the perfect run");
  assert.deepEqual([mid.get("eve").sweeps.total, mid.get("eve").sweeps.current, mid.get("eve").noDonut.current], [1, 0, 0], "a 0-2 week is a shutout: it ends both streaks");
  // the group's own figures use the same weeks
  const group = buildGroupStats({ players: [{ id: "ann", first_name: "Ann" }, { id: "bob", first_name: "Bob" }, { id: "cat", first_name: "Cat" }, { id: "dan", first_name: "Dan" }, { id: "eve", first_name: "Eve" }], seasons, periods, games: [], lines: [], picks });
  assert.deepEqual(group.weeks, { total: 7, donut: 2, split: 1, sweep: 4 }, "w1: Ann, Dan, Eve 2-0 and Bob 0-2; w2: Ann 2-0, Dan 1-1, Eve 0-2");
  // once the whole week is final, the missing pick is a loss and the week counts for everyone whose picks are all graded
  const settled = weeklyStreaks({ seasons, periods, picks, settledPeriodIds: new Set(["w2"]) });
  assert.deepEqual([settled.get("cat").sweeps.total, settled.get("cat").noDonut.current], [0, 0], "Cat's graded loss and her pick not made is a 0-2 week");
  assert.equal(settled.get("bob").noDonut.current, 1, "a pending pick leaves the week out of the counted weeks even after the week settles, but its win still keeps it shutout free");
});

test("Perfect Weeks count every round but the Super Bowl: a regular 2-0 week and a playoff round won pick for pick; the streaks stay regular season", () => {
  const round = (id, name, order, max) => ({ id, season_id: "s26", display_name: name, display_order: order, period_type: "playoff", status: "complete", max_picks: max });
  const rounds = [round("wc", "Wild Card", 19, 6), round("div", "Divisional Round", 20, 4), round("conf", "Conference Championships", 21, 2), round("sb", "Super Bowl", 22, 1)];
  const periodsWithRounds = [week("s26", 1), week("s26", 2), ...rounds];
  const gameRows = [
    ...Array.from({ length: 6 }, (_, i) => ({ id: `wc${i}`, scoring_period_id: "wc", status: "final" })),
    ...Array.from({ length: 4 }, (_, i) => ({ id: `div${i}`, scoring_period_id: "div", status: "final" })),
    { id: "conf0", scoring_period_id: "conf", status: "final" }, { id: "conf1", scoring_period_id: "conf", status: "postponed" },   // only one playable game
    { id: "sb0", scoring_period_id: "sb", status: "final" },
  ];
  const entry = (playerId, periodId, results) => results.map((result, i) => ({ id: `${playerId}-${periodId}-${i}`, player_id: playerId, scoring_period_id: periodId, result }));
  const picks = [
    ...entry("ann", "s26-w1", ["win", "win"]), ...entry("ann", "s26-w2", ["win", "loss"]),   // one regular perfect week
    ...entry("ann", "wc", Array(6).fill("win")),                                            // a perfect Wild Card round
    ...entry("ann", "div", ["win", "win", "win", "loss"]),                                 // not perfect
    ...entry("ann", "conf", ["win"]),                                                       // one playable game, won: perfect
    ...entry("ann", "sb", ["win"]),                                                         // the Super Bowl never counts
    ...entry("bob", "wc", ["win", "win", "win", "win", "win", "loss"]),                    // 5-1 is not perfect
    ...entry("bob", "div", ["win", "win", "win"]),                                         // three wins, one pick not made: not perfect
    ...entry("bob", "sb", ["win"]),
    ...entry("cat", "wc", Array(6).fill("win")),                                           // a player with playoff rounds only still appears
  ];
  const streaks = weeklyStreaks({ seasons, periods: periodsWithRounds, picks, games: gameRows });
  assert.equal(streaks.get("ann").sweeps.total, 3, "regular 2-0 + Wild Card + Conference; not the Divisional 3-1 and not the Super Bowl");
  assert.deepEqual([streaks.get("ann").sweeps.longest, streaks.get("ann").sweeps.current], [1, 0], "the streaks follow regular weeks only");
  assert.equal(streaks.get("bob")?.sweeps.total ?? 0, 0, "a 5-1 round, a round with a pick not made, and the Super Bowl are not perfect weeks");
  assert.equal(streaks.get("cat").sweeps.total, 1, "a perfect round counts for a player with no regular weeks");
  assert.equal(streaks.get("cat").noDonut.longest, 0);
  // Without game rows a round allows its full max_picks.
  assert.equal(weeklyStreaks({ seasons, periods: periodsWithRounds, picks }).get("ann").sweeps.total, 2, "the Conference Championships need both picks when no game rows are given");
  // A round counts the moment the player's picks are all in and won, before the round itself finishes.
  const open = periodsWithRounds.map((period) => (period.id === "wc" ? { ...period, status: "active" } : period));
  assert.equal(weeklyStreaks({ seasons, periods: open, picks, games: gameRows.map((game) => (game.id === "wc5" ? { ...game, status: "scheduled" } : game)) }).get("cat").sweeps.total, 1);
});

test("a loss in a week still being played ends the 2-0 streak at once, though the week is not yet a counted week", () => {
  const one = [{ id: "s", year: 2026 }];
  const wk = (n, status) => ({ id: `w${n}`, season_id: "s", display_order: n, period_type: "regular", status, max_picks: 2 });
  const rows = [];
  const add = (periodId, result) => rows.push({ id: `${periodId}-${rows.length}`, player_id: "rick", game_id: `g${rows.length}`, scoring_period_id: periodId, selected_team_id: "t", result });
  for (const w of ["w1", "w2", "w3"]) { add(w, "win"); add(w, "win"); }
  // Week 4 is being played: one pick lost, the other not yet played.
  add("w4", "loss"); add("w4", "pending");
  const periodsNow = [wk(1, "complete"), wk(2, "complete"), wk(3, "complete"), wk(4, "active")];
  const streak = weeklyStreaks({ seasons: one, periods: periodsNow, picks: rows }).get("rick");
  assert.equal(streak.sweeps.current, 0, "three perfect weeks, then a loss in week 4: the run is over");
  assert.equal(streak.sweeps.longest, 3, "the best run stays 3");
  assert.equal(streak.noDonut.current, 3, "a week with a loss and a game left is still 1-1 or 0-2: not counted yet for the win-a-week streak");
  // Without the loss the pending week leaves the streak alone.
  rows.splice(-2); add("w4", "win"); add("w4", "pending");
  assert.equal(weeklyStreaks({ seasons: one, periods: periodsNow, picks: rows }).get("rick").sweeps.current, 3);
});

test("the first win of a week still being played extends the shutout-free streak at once", () => {
  const one = [{ id: "s", year: 2026 }];
  const wk = (n, status) => ({ id: `w${n}`, season_id: "s", display_order: n, period_type: "regular", status, max_picks: 2 });
  const rows = [];
  const add = (periodId, result) => rows.push({ id: `${periodId}-${rows.length}`, player_id: "rick", game_id: `g${rows.length}`, scoring_period_id: periodId, selected_team_id: "t", result });
  add("w1", "win"); add("w1", "loss"); add("w2", "win"); add("w2", "win");
  const periodsNow = [wk(1, "complete"), wk(2, "complete"), wk(3, "active")];
  add("w3", "win"); add("w3", "pending");   // a win, the other game not played yet
  let streak = weeklyStreaks({ seasons: one, periods: periodsNow, picks: rows }).get("rick");
  assert.deepEqual([streak.noDonut.current, streak.noDonut.longest], [3, 3], "the week 3 win makes three shutout-free weeks now");
  assert.deepEqual([streak.sweeps.current, streak.sweeps.total], [1, 1], "the week is not yet a 2-0, so the perfect run and total wait");
  rows.splice(-1);   // a win and the second pick not made yet
  streak = weeklyStreaks({ seasons: one, periods: periodsNow, picks: rows }).get("rick");
  assert.equal(streak.noDonut.current, 3, "a win counts before the second pick is even made");
  // a player whose only week is in play, with a win, appears with a one-week streak
  const fresh = weeklyStreaks({ seasons: one, periods: [wk(1, "active")], picks: [{ id: "x", player_id: "zac", game_id: "g", scoring_period_id: "w1", selected_team_id: "t", result: "win" }] }).get("zac");
  assert.deepEqual([fresh.noDonut.current, fresh.sweeps.total], [1, 0]);
});

test("a week with an extra pick (three picks) is a sweep only when every pick won, never a padded 2-0", () => {
  const seasons3 = [{ id: "x26", year: 2026 }];
  const periods3 = [week("x26", 1), week("x26", 2), week("x26", 3)];
  const games3 = [], lines3 = [], picks3 = [];
  const add = (periodId, playerId, results) => results.forEach((result) => {
    const id = `x${games3.length}`;
    games3.push({ id, home_team_id: "fav", away_team_id: "dog", home_score: 27, away_score: 20, is_neutral_site: false });
    lines3.push({ game_id: id, favorite_team_id: "fav", locked_spread: 3 });
    picks3.push({ id: `xp${picks3.length}`, player_id: playerId, game_id: id, scoring_period_id: periodId, selected_team_id: result === "win" ? "fav" : "dog", result });
  });
  add("x26-w1", "ann", ["win", "win", "win"]);    // 3-0: a sweep
  add("x26-w2", "ann", ["win", "win", "loss"]);   // 2-1: a split, not a sweep
  add("x26-w3", "ann", ["loss", "loss", "loss"]); // 0-3: a donut
  const result = buildGroupStats({ players, seasons: seasons3, periods: periods3, games: games3, lines: lines3, picks: picks3 });
  assert.deepEqual(result.weeks, { total: 3, donut: 1, split: 1, sweep: 1 });
});
