import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";
import { freshYear } from "./test-supabase.mjs";

// Runs on every isolated workflow run (same gate as the weekly rehearsal).
const enabled = process.env.PICKEM_WEEKLY_REHEARSAL === "true"
  && process.env.PICKEM_TEST_DATABASE_CONFIRMATION === "isolated"
  && Boolean(process.env.PICKEM_TEST_DATABASE_URL);

test("isolated Survivor practice: Survivor's rules (each team once a season, locked at kickoff, regular weeks only), kept apart from the pool", {
  skip: !enabled && "Set the isolated PICKEM_TEST_* variables with PICKEM_WEEKLY_REHEARSAL=true.",
}, async () => {
  const client = new pg.Client({ connectionString: process.env.PICKEM_TEST_DATABASE_URL });
  await client.connect();
  await client.query("begin");
  try {
    const one = async (sql, values = []) => (await client.query(sql, values)).rows[0];
    const token = `practice-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const season = await one("insert into public.seasons(year, state) values ($1, 'regular_season') returning id", [await freshYear(client, 7000, 1000)]);
    const start = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const period = async (name, type, order) => (await one(`insert into public.scoring_periods(season_id, display_name, period_type, max_picks, status, display_order, starts_at, ends_at)
      values ($1, $2, $3, 2, $4, $5, $6, $7) returning id`, [season.id, name, type, order === 1 ? 'active' : 'upcoming', order, start, new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000)])).id;
    const weekOne = await period("Practice week 1", "regular", 1);
    const weekTwo = await period("Practice week 2", "regular", 2);
    const playoff = await period("Practice playoff", "playoff", 19);
    // Its own teams, gone with the rollback: a team read from the shared table can be another test file's, deleted before the games go in.
    const teams = [];
    for (let index = 0; index < 6; index += 1) {
      teams.push((await one("insert into public.teams(abbreviation, city, mascot, full_name) values ($1, 'Practice', $2, $3) returning id",
        [`${token.slice(-4)}${index}`.toUpperCase(), `Team ${index}`, `Practice ${index} ${token}`])).id);
    }
    const commissioner = await one("insert into public.players(first_name, is_commissioner) values ($1, true) returning id", [`Practice ${token}`]);
    let index = 0;
    const game = async (periodId, away, home, hoursAhead) => {
      const kickoff = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
      index += 1;
      return (await one(`insert into public.games(external_game_id, schedule_source, schedule_source_event_id, scoring_period_id, away_team_id, home_team_id,
        kickoff_at, line_lock_at, is_international, gameweek_key) values ($1, 'nflverse', $2, $3, $4, $5, $6, $7, false, public.nfl_gameweek_key($8)) returning id`,
      [`nflverse:${token}-${index}`, `${token}-${index}`, periodId, away, home, kickoff.toISOString(), new Date(kickoff.getTime() - 60 * 60 * 1000).toISOString(), start])).id;
    };
    const ahead = await game(weekOne, teams[0], teams[1], 48);
    const later = await game(weekOne, teams[2], teams[3], 72);
    const nextWeek = await game(weekTwo, teams[0], teams[4], 96);   // every period here shares one window, so all kickoffs fall inside it
    const playoffGame = await game(playoff, teams[2], teams[5], 110);
    const save = (periodId, gameId, teamId) => client.query("select public.save_survivor_practice_pick($1, $2, $3, $4)", [commissioner.id, periodId, gameId, teamId]);
    const refused = async (call, message) => {
      await client.query("savepoint refusal");
      await assert.rejects(call(), (error) => error.message.includes(message));   // called only once the savepoint is set
      await client.query("rollback to savepoint refusal");
    };
    const practice = async () => (await client.query("select scoring_period_id, team_id from public.survivor_practice_picks where player_id = $1 order by created_at", [commissioner.id])).rows;

    // A team in this week's game, then changed to another before either kicks off: one practice pick for the week.
    await save(weekOne, ahead, teams[0]);
    await save(weekOne, later, teams[2]);
    assert.deepEqual(await practice(), [{ scoring_period_id: weekOne, team_id: teams[2] }]);

    // A team in no game of the week, or not in the chosen game, is refused.
    await refused(() => save(weekOne, ahead, teams[2]), "That team is not in this game.");
    await refused(() => save(weekOne, nextWeek, teams[0]), "That game is not in this week.");

    // Each team once a season: week 1 back on its first team, which week 2 may then not use; a fresh one is taken.
    await save(weekOne, ahead, teams[0]);
    await refused(() => save(weekTwo, nextWeek, teams[0]), "You already used that team this season.");
    await save(weekTwo, nextWeek, teams[4]);

    // Locked at kickoff: a game under way cannot be chosen, and once this week's team has kicked off it cannot change.
    await client.query("update public.games set kickoff_at = clock_timestamp() - interval '1 minute' where id = $1", [ahead]);
    await refused(() => save(weekOne, ahead, teams[1]), "That game has already kicked off.");
    await refused(() => save(weekOne, later, teams[3]), "This week's practice team has already kicked off.");

    // Survivor has no playoff weeks, and nor does practice.
    await refused(() => save(playoff, playoffGame, teams[2]), "Survivor practice is for regular-season weeks.");

    // Kept apart from the pool: no Survivor entry or Survivor pick was made for the practice player.
    assert.equal(Number((await one("select count(*) from public.survivor_picks sp join public.survivor_entries se on se.id = sp.survivor_entry_id where se.player_id = $1", [commissioner.id])).count), 0);
  } finally {
    await client.query("rollback");
    await client.end();
  }
});
