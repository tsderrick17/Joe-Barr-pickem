import { freshYear } from "./test-supabase.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";

// How often the Bowl worker is called (owner, 2026-12-03: as quick as the NFL's scores), run for real: bowl_sync_interval is the shortest gap the
// five-minute dispatcher allows between two calls. Each step is a little under its nominal length so a tick that runs a moment early is not skipped.
// Everything runs inside one rolled-back transaction on the isolated database.
const enabled = process.env.PICKEM_WEEKLY_REHEARSAL === "true"
  && process.env.PICKEM_TEST_DATABASE_CONFIRMATION === "isolated"
  && Boolean(process.env.PICKEM_TEST_DATABASE_URL);

const HOUR = 60 * 60 * 1000;
const at = (offsetMs) => new Date(Date.now() + offsetMs).toISOString();

test("the Bowl worker: every five minutes while a bowl is on, waiting for its final or due a line lock, fifteen before kickoff, hourly the month before, daily otherwise", {
  skip: !enabled && "Set PICKEM_WEEKLY_REHEARSAL=true with the confirmed isolated database to run the Bowl worker's cadence.",
}, async () => {
  const client = new pg.Client({ connectionString: process.env.PICKEM_TEST_DATABASE_URL });
  await client.connect();
  await client.query("begin");
  try {
    const token = `cadence-${Date.now()}`;
    const season = (await client.query("insert into public.bowl_pool_seasons (season_year, player_visible_at) values ($1, $2) returning id",
      [await freshYear(client, 5000, 4000, { table: "bowl_pool_seasons" }), at(-24 * HOUR)])).rows[0];
    const gap = async () => (await client.query("select extract(epoch from public.bowl_sync_interval($1, clock_timestamp()))::integer as seconds", [season.id])).rows[0].seconds;
    const setSeason = (firstKickoff, status = "open") => client.query("update public.bowl_pool_seasons set first_kickoff_at = $2, status = $3 where id = $1", [season.id, firstKickoff, status]);
    const team = async (side) => (await client.query("insert into public.bowl_pool_teams (provider_team_id, display_name, short_name) values ($1, $1, $2) returning id", [`${token}-${side}`, side])).rows[0].id;
    const [away, home] = [await team("A"), await team("H")];
    const game = (await client.query(`
      insert into public.bowl_pool_games (season_id, provider_game_id, bowl_name, kickoff_at, line_lock_at, order_index, away_team_id, home_team_id)
      values ($1, $2, 'Cadence Bowl', $3, $3, 1, $4, $5) returning id
    `, [season.id, `${token}-g`, at(3 * HOUR), away, home])).rows[0].id;

    await setSeason(null);
    assert.equal(await gap(), 24 * 3600, "no bowl scheduled yet: once a day");
    await setSeason(at(40 * 24 * HOUR));
    assert.equal(await gap(), 24 * 3600, "the first bowl over a month away: once a day");
    await setSeason(at(10 * 24 * HOUR));
    assert.equal(await gap(), 55 * 60, "the month before the first bowl: about hourly");
    // Game day before the first bowl (owner, 2026-12-15: the "lines are set" email sat stuck): its line-lock time has come and the line is not
    // locked, so every five minutes until it is; once locked, back to about hourly.
    await setSeason(at(9 * HOUR));
    await client.query("set local session_replication_role = replica");   // as below: moved by hand, without the line-freeze triggers
    await client.query("update public.bowl_pool_games set line_lock_at = $2 where id = $1", [game, at(-10 * 60 * 1000)]);
    assert.equal(await gap(), 4 * 60 + 30, "a line due to lock and not locked: every five minutes");
    await client.query("insert into public.bowl_pool_game_lines (game_id, favorite_team_id, source_spread, locked_spread, source, source_captured_at, locked_at) values ($1, $2, 3, 3.5, 'ESPN', clock_timestamp(), null)", [game, home]);
    assert.equal(await gap(), 4 * 60 + 30, "a preliminary line not yet locked: still every five minutes");
    await client.query("update public.bowl_pool_game_lines set locked_at = clock_timestamp() where game_id = $1", [game]);
    assert.equal(await gap(), 55 * 60, "the line locked: about hourly again");
    await client.query("update public.bowl_pool_games set line_lock_at = kickoff_at where id = $1", [game]);
    await client.query("delete from public.bowl_pool_game_lines where game_id = $1", [game]);
    await client.query("set local session_replication_role = origin");
    await setSeason(at(-24 * HOUR));
    assert.equal(await gap(), 14 * 60 + 30, "a bowl still to kick off: about every fifteen minutes");

    // The game kicks off (moved into the past without the freeze firing, as the clock would): every five minutes until it is final.
    await client.query("set local session_replication_role = replica");
    await client.query("update public.bowl_pool_games set kickoff_at = $2, line_lock_at = $2 where id = $1", [game, at(-HOUR)]);
    await client.query("set local session_replication_role = origin");
    assert.equal(await gap(), 4 * 60 + 30, "kicked off, not yet marked live: every five minutes");
    await client.query("update public.bowl_pool_games set status = 'live' where id = $1", [game]);
    assert.equal(await gap(), 4 * 60 + 30, "live: every five minutes");
    // ESPN calls it final and the backup has not yet: the wait is kept on the game, which is still live, so the checks stay every five minutes.
    await client.query("update public.bowl_pool_games set espn_final_seen_at = clock_timestamp() where id = $1", [game]);
    assert.equal(await gap(), 4 * 60 + 30, "waiting on the score backup: every five minutes");
    await client.query("update public.bowl_pool_games set status = 'final', away_score = 21, home_score = 24, finalized_at = clock_timestamp() where id = $1", [game]);
    assert.equal(await gap(), 24 * 3600, "every bowl final: once a day");
    await setSeason(at(-24 * HOUR), "complete");
    assert.equal(await gap(), 24 * 3600, "the season complete: once a day");
  } finally {
    await client.query("rollback");
    await client.end();
  }
});
