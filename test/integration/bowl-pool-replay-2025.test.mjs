import { freshYear } from "./test-supabase.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import pg from "pg";
import { espnGameIsFinal, espnHeadline, headlineIsChampionship, headlineIsPoolGame } from "../../src/lib/bowl-pool-espn-schedule.js";

// Last season, replayed (owner, 2026-12-03: "very worried about bowl game grading"). The 2025 Bowl Pool was scored by hand, so the database's
// grading had never met a real bowl season. Every one of last season's 46 pool games (each FBS bowl and Playoff game, two of them in overtime)
// is set up as ESPN listed it, four players pick every game, and the real scores are saved exactly as the Bowl worker saves them. Then the
// database grades them and crowns a champion, and every grade is checked against the spread worked out here, independently.
// Everything runs inside one rolled-back transaction on the isolated database. The scores come from test/fixtures/espn-bowls-2025.json,
// recorded from ESPN; the lines are made up (ESPN keeps no line on a past game), half points so no game pushes, and a few pick'ems.
const enabled = process.env.PICKEM_WEEKLY_REHEARSAL === "true"
  && process.env.PICKEM_TEST_DATABASE_CONFIRMATION === "isolated"
  && Boolean(process.env.PICKEM_TEST_DATABASE_URL);

const HOUR = 60 * 60 * 1000;
const at = (offsetMs) => new Date(Date.now() + offsetMs).toISOString();
const fixture = JSON.parse(await readFile(new URL("../fixtures/espn-bowls-2025.json", import.meta.url), "utf8"));
const poolGames = fixture.events
  .filter((event) => espnGameIsFinal(event) && headlineIsPoolGame(espnHeadline(event)))
  .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));

/** A made-up line for a game, from its ESPN id alone (never from its score): a half-point spread, every seventh game a pick'em. */
function lineOf(event) {
  const id = Number(event.id);
  return { spread: id % 7 === 0 ? 0 : (id % 13) + 0.5, favorite: id % 2 === 0 ? "home" : "away" };
}

/** The score of each side, as the worker reads it: the competitor ESPN marks away or home. */
function scoresOf(event) {
  const competitors = event.competitions[0].competitors;
  const side = (homeAway) => Number(competitors.find((competitor) => competitor.homeAway === homeAway).score);
  return { away: side("away"), home: side("home") };
}

/** Whether a pick on `side` covers: its points, plus the spread if it is the underdog or minus it if the favorite, beat the other side's. A tie loses. */
function covers(event, side) {
  const score = scoresOf(event);
  const other = side === "home" ? "away" : "home";
  const { spread, favorite } = lineOf(event);
  return score[side] + (favorite === side ? -spread : spread) > score[other];
}

async function one(client, sql, values = []) {
  const result = await client.query(sql, values);
  assert.equal(result.rowCount, 1, sql);
  return result.rows[0];
}

test("last season's 46 bowls, replayed: every pick is graded as the spread says, and the champion is the player with the most wins", {
  skip: !enabled && "Set PICKEM_WEEKLY_REHEARSAL=true with the confirmed isolated database to replay last season.",
}, async () => {
  assert.equal(poolGames.length, 46, "every FBS bowl and Playoff game of last season, and no FCS game or Celebration Bowl");
  const championship = poolGames.find((event) => headlineIsChampionship(espnHeadline(event)));
  assert.ok(championship, "the national championship is among them");
  const championshipTotal = scoresOf(championship).away + scoresOf(championship).home;

  const client = new pg.Client({ connectionString: process.env.PICKEM_TEST_DATABASE_URL });
  await client.connect();
  await client.query("begin");
  try {
    const token = `replay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const season = await one(client, "insert into public.bowl_pool_seasons (season_year, player_visible_at) values ($1, $2) returning id",
      [await freshYear(client, 5000, 4000, { table: "bowl_pool_seasons" }), at(-24 * HOUR)]);
    const teamIds = new Map();
    const teamId = async (team) => {
      if (!teamIds.has(team.id)) {
        teamIds.set(team.id, (await one(client, "insert into public.bowl_pool_teams (provider_team_id, display_name, short_name) values ($1, $2, $3) returning id",
          [`${token}-${team.id}`, team.displayName, team.abbreviation])).id);
      }
      return teamIds.get(team.id);
    };

    // Each game as the schedule pull leaves it: both teams, a kickoff still ahead (so picks can be made), and its line already locked.
    const games = [];
    for (const [index, event] of poolGames.entries()) {
      const competitors = event.competitions[0].competitors;
      const away = await teamId(competitors.find((competitor) => competitor.homeAway === "away").team);
      const home = await teamId(competitors.find((competitor) => competitor.homeAway === "home").team);
      const kickoff = at((index + 2) * HOUR);
      const game = (await one(client, `
        insert into public.bowl_pool_games (season_id, provider_game_id, bowl_name, kickoff_at, line_lock_at, order_index, away_team_id, home_team_id, is_cfp)
        values ($1, $2, $3, $4, $4, $5, $6, $7, $8) returning id
      `, [season.id, `${token}:espn:${event.id}`, espnHeadline(event), kickoff, index + 1, away, home, /playoff|championship/i.test(espnHeadline(event))])).id;
      const { spread, favorite } = lineOf(event);
      await client.query("insert into public.bowl_pool_game_lines (game_id, favorite_team_id, source_spread, locked_spread, source, source_captured_at, locked_at) values ($1, $2, $3, $3, 'replay', clock_timestamp(), clock_timestamp())",
        [game, favorite === "home" ? home : away, spread]);
      games.push({ event, id: game, team: { away, home } });
    }

    // The schedule pull marks the national championship on the season (ESPN's headline says which); the champion is crowned from it.
    await client.query("update public.bowl_pool_seasons set championship_game_id = $2 where id = $1", [season.id, games.find((game) => game.event === championship).id]);

    // Four players, each picking every game a different way, and each guessing the championship's total points differently.
    const players = {};
    const plans = {
      home: () => "home",
      away: () => "away",
      favorite: (event) => lineOf(event).favorite,
      underdog: (event) => (lineOf(event).favorite === "home" ? "away" : "home"),
    };
    const guesses = { home: championshipTotal + 3, away: championshipTotal - 1, favorite: championshipTotal + 10, underdog: null };
    for (const [name, plan] of Object.entries(plans)) {
      players[name] = (await one(client, "insert into public.players (first_name) values ($1) returning id", [`Replay ${name} ${token}`])).id;
      const picks = games.map((game) => ({ game_id: game.id, team_id: game.team[plan(game.event)] }));
      await client.query("select public.save_bowl_pool_submission($1, $2, true, $3::jsonb, $4)", [players[name], season.id, JSON.stringify(picks), guesses[name]]);
    }

    // The games are played: each kicks off (its kickoff moved into the past without firing the freeze, as the clock would) and its final score
    // is saved by the same statement the Bowl worker runs when ESPN says the game is final.
    await client.query("set local session_replication_role = replica");
    for (const game of games) await client.query("update public.bowl_pool_games set kickoff_at = $2, line_lock_at = $2, status = 'live' where id = $1", [game.id, at(-6 * HOUR)]);
    await client.query("update public.bowl_pool_seasons set first_kickoff_at = $2 where id = $1", [season.id, at(-6 * HOUR)]);
    await client.query("set local session_replication_role = origin");
    for (const game of games) {
      const score = scoresOf(game.event);
      await client.query("update public.bowl_pool_games set status = 'final', away_score = $2, home_score = $3, finalized_at = clock_timestamp() where id = $1", [game.id, score.away, score.home]);
    }

    const missing = await one(client, "select public.settle_bowl_pool_missing_picks(clock_timestamp()) as count");
    assert.equal(missing.count, 0, "every player picked every game");
    const graded = await one(client, "select public.grade_bowl_pool_final_picks(clock_timestamp()) as count");
    assert.equal(graded.count, 46 * 4, "every pick of every game is graded in one go");
    const again = await one(client, "select public.grade_bowl_pool_final_picks(clock_timestamp()) as count");
    assert.equal(again.count, 0, "grading again changes nothing");

    const rows = (await client.query(`
      select entry.player_id, pick.game_id, pick.result, receipt.result as receipt
      from public.bowl_pool_picks pick
      join public.bowl_pool_entries entry on entry.id = pick.entry_id
      left join public.bowl_pool_game_results receipt on receipt.entry_id = pick.entry_id and receipt.game_id = pick.game_id
      where entry.season_id = $1
    `, [season.id])).rows;
    const wins = {};
    for (const [name, plan] of Object.entries(plans)) {
      wins[name] = 0;
      for (const game of games) {
        const row = rows.find((candidate) => candidate.player_id === players[name] && candidate.game_id === game.id);
        const expected = covers(game.event, plan(game.event)) ? "win" : "loss";
        const label = `${espnHeadline(game.event)} (${game.event.name}, ${game.event.status.type.detail}): the ${name} pick`;
        assert.equal(row?.result, expected, label);
        assert.equal(row?.receipt, expected, `${label} has its matching result receipt`);
        if (expected === "win") wins[name] += 1;
      }
    }
    // No game pushes, so the home and away players' wins add up to every game, and so do the favorite and underdog players'.
    assert.equal(wins.home + wins.away, 46);
    assert.equal(wins.favorite + wins.underdog, 46);

    // The champion: the most wins; among the leaders, the guess nearest the championship's total; no guess loses that tiebreaker.
    const top = Math.max(...Object.values(wins));
    const leaders = Object.keys(wins).filter((name) => wins[name] === top);
    const guessed = leaders.filter((name) => guesses[name] !== null);
    const nearest = guessed.length ? Math.min(...guessed.map((name) => Math.abs(guesses[name] - championshipTotal))) : null;
    const expectedChampions = nearest === null ? leaders : guessed.filter((name) => Math.abs(guesses[name] - championshipTotal) === nearest);
    await client.query("select public.refresh_bowl_pool_champion($1, clock_timestamp())", [season.id]);
    const crowned = (await client.query("select player_id, wins from public.bowl_pool_championships where season_id = $1", [season.id])).rows;
    assert.deepEqual(crowned.map((row) => row.player_id).sort(), expectedChampions.map((name) => players[name]).sort(), `champion of ${JSON.stringify(wins)}`);
    for (const row of crowned) assert.equal(row.wins, top);
  } finally {
    await client.query("rollback");
    await client.end();
  }
});
