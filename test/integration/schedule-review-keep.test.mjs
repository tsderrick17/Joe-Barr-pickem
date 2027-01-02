import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";
import { freshYear } from "./test-supabase.mjs";

// Runs on every isolated workflow run (same gate as the weekly rehearsal).
const enabled = process.env.PICKEM_WEEKLY_REHEARSAL === "true"
  && process.env.PICKEM_TEST_DATABASE_CONFIRMATION === "isolated"
  && Boolean(process.env.PICKEM_TEST_DATABASE_URL);

test("isolated schedule reviews: Keep as is settles a locked game's new time, the same schedule never asks again, a different one does", {
  skip: !enabled && "Set the isolated PICKEM_TEST_* variables with PICKEM_WEEKLY_REHEARSAL=true.",
}, async () => {
  const client = new pg.Client({ connectionString: process.env.PICKEM_TEST_DATABASE_URL });
  await client.connect();
  await client.query("begin");
  try {
    const one = async (sql, values = []) => (await client.query(sql, values)).rows[0];
    const token = `keep-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const season = await one("insert into public.seasons(year, state) values ($1, 'regular_season') returning id", [await freshYear(client, 7000, 1000)]);
    const start = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const period = await one(`insert into public.scoring_periods(season_id, display_name, period_type, max_picks, status, display_order, starts_at, ends_at)
      values ($1, 'Keep week', 'regular', 2, 'active', 1, $2, $3) returning id`, [season.id, start, new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000)]);
    // Its own teams, gone with the rollback: a team read from the shared table can be another test file's, deleted before the games go in.
    const teams = [];
    for (let index = 0; index < 4; index += 1) {
      teams.push((await one("insert into public.teams(abbreviation, city, mascot, full_name) values ($1, 'Keep', $2, $3) returning id",
        [`${token.slice(-4)}${index}`.toUpperCase(), `Team ${index}`, `Keep ${index} ${token}`])).id);
    }
    const commissioner = await one("insert into public.players(first_name, is_commissioner) values ($1, true) returning id", [`Keep ${token}`]);

    // Two games: one already locked (its new time needs the Commissioner), one far ahead (the importer moves it by itself).
    const payload = [];
    for (const [index, hours] of [[0, 2], [1, 72]]) {
      const kickoff = new Date(Date.now() + hours * 60 * 60 * 1000);
      const row = { schedule_source_event_id: `${token}-${index}`, scoring_period_id: period.id, away_team_id: teams[index * 2], home_team_id: teams[index * 2 + 1],
        kickoff_at: kickoff.toISOString(), line_lock_at: new Date(kickoff.getTime() - 60 * 60 * 1000).toISOString(), is_international: false };
      payload.push(row);
      await client.query(`insert into public.games(external_game_id, schedule_source, schedule_source_event_id, scoring_period_id, away_team_id, home_team_id,
        kickoff_at, line_lock_at, is_international, gameweek_key) values ($1, 'nflverse', $2, $3, $4, $5, $6, $7, false, public.nfl_gameweek_key($8))`,
      [`nflverse:${row.schedule_source_event_id}`, row.schedule_source_event_id, period.id, row.away_team_id, row.home_team_id, row.kickoff_at, row.line_lock_at, start]);
    }
    const lockedId = (await one("select id from public.games where schedule_source_event_id = $1", [payload[0].schedule_source_event_id])).id;
    await client.query("update public.games set line_lock_at = clock_timestamp() - interval '1 minute' where id = $1", [lockedId]);
    const savedKickoff = (await one("select kickoff_at from public.games where id = $1", [lockedId])).kickoff_at.toISOString();

    const reconcile = async (moveHours) => {
      const kickoff = new Date(Date.parse(payload[0].kickoff_at) + moveHours * 60 * 60 * 1000);
      const games = [{ ...payload[0], kickoff_at: kickoff.toISOString(), line_lock_at: new Date(kickoff.getTime() - 60 * 60 * 1000).toISOString() }, payload[1]];
      return one("select * from public.reconcile_full_schedule_atomically($1, $2::jsonb)", [season.id, JSON.stringify(games)]);
    };
    const open = () => client.query("select id, review_type from public.schedule_change_reviews where game_id = $1 and resolved_at is null", [lockedId]);

    // The provider moves the locked game 3 hours: a review, and the game keeps its time.
    assert.equal((await reconcile(3)).review_games, 1);
    const review = (await open()).rows[0];
    assert.equal(review.review_type, "timing_after_lock");

    // Keep as is: settled, recorded, audited; the game is untouched.
    await client.query("select public.keep_schedule_as_is($1, $2)", [review.id, commissioner.id]);
    const kept = await one("select resolution, resolved_by from public.schedule_change_reviews where id = $1", [review.id]);
    assert.deepEqual(kept, { resolution: "kept", resolved_by: commissioner.id });
    assert.equal((await one("select count(*)::int as n from public.audit_logs where action = 'schedule_change_kept' and entity_id = $1", [lockedId])).n, 1);
    assert.equal((await one("select kickoff_at from public.games where id = $1", [lockedId])).kickoff_at.toISOString(), savedKickoff);
    await client.query("savepoint refusal");
    await assert.rejects(client.query("select public.keep_schedule_as_is($1, $2)", [review.id, commissioner.id]), /already settled/);
    await client.query("rollback to savepoint refusal");

    // The same schedule again, even once the game has gone final: nothing asks.
    assert.equal((await reconcile(3)).review_games, 0);
    assert.equal((await open()).rows.length, 0);
    await client.query("set local session_replication_role = replica");
    await client.query("update public.games set status = 'final', away_score = 20, home_score = 17 where id = $1", [lockedId]);
    await client.query("set local session_replication_role = origin");
    assert.equal((await reconcile(3)).review_games, 0);

    // A different time from the provider is new information: it asks again.
    assert.equal((await reconcile(5)).review_games, 1);
    assert.equal((await open()).rows.length, 1);
  } finally {
    await client.query("rollback");
    await client.end();
  }
});
