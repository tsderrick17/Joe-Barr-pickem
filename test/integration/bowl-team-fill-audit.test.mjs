import { freshYear } from "./test-supabase.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";

// Runs on every isolated workflow run (same gate as the weekly rehearsal).
const enabled = process.env.PICKEM_WEEKLY_REHEARSAL === "true"
  && process.env.PICKEM_TEST_DATABASE_CONFIRMATION === "isolated"
  && Boolean(process.env.PICKEM_TEST_DATABASE_URL);

const HOUR = 60 * 60 * 1000;
const at = (offsetMs) => new Date(Date.now() + offsetMs).toISOString();

async function one(client, sql, values = []) {
  const result = await client.query(sql, values);
  assert.equal(result.rowCount, 1, sql);
  return result.rows[0];
}

test("isolated Bowl Pool: ESPN filling in Team TBD is not a change to review; a kickoff move or a replaced team is", {
  skip: !enabled && "Set the isolated PICKEM_TEST_* variables with PICKEM_WEEKLY_REHEARSAL=true.",
}, async () => {
  const client = new pg.Client({ connectionString: process.env.PICKEM_TEST_DATABASE_URL });
  await client.connect();
  await client.query("begin");
  try {
    const token = `team-fill-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const season = await one(client, "insert into public.bowl_pool_seasons (season_year, player_visible_at) values ($1, $2) returning id", [await freshYear(client, 5000, 4000, { table: "bowl_pool_seasons" }), at(24 * HOUR)]);
    const teams = [];
    for (let index = 0; index < 3; index += 1) {
      teams.push((await one(client, "insert into public.bowl_pool_teams (provider_team_id, display_name, short_name, abbreviation) values ($1, $2, $3, $3) returning id", [`${token}-t${index}`, `Fill Team ${index} ${token}`, `F${index}`])).id);
    }
    const game = await one(client, `
      insert into public.bowl_pool_games (season_id, provider_game_id, bowl_name, kickoff_at, line_lock_at, order_index, is_cfp)
      values ($1, $2, 'Fill Bowl', $3, $3, 1, false) returning id
    `, [season.id, `${token}-g`, at(10 * 24 * HOUR)]);
    const changes = async () => (await client.query("select old_home_team_id, new_home_team_id, old_kickoff_at = new_kickoff_at as same_time from public.bowl_pool_schedule_changes where game_id = $1 order by detected_at", [game.id])).rows;

    await client.query("update public.bowl_pool_games set away_team_id = $2, home_team_id = $3 where id = $1", [game.id, teams[0], teams[1]]);
    assert.deepEqual(await changes(), [], "teams filled in from Team TBD are not logged");

    await client.query("update public.bowl_pool_games set kickoff_at = kickoff_at + interval '3 hours', line_lock_at = line_lock_at + interval '3 hours' where id = $1", [game.id]);
    assert.equal((await changes()).length, 1, "a kickoff move is logged");

    await client.query("update public.bowl_pool_games set home_team_id = $2 where id = $1", [game.id, teams[2]]);
    const logged = await changes();
    assert.equal(logged.length, 2, "a replaced team is logged");
    assert.equal(logged[1].old_home_team_id, teams[1]);
    assert.equal(logged[1].new_home_team_id, teams[2]);
    assert.equal(logged[1].same_time, true);
  } finally {
    await client.query("rollback");
    await client.end();
  }
});
