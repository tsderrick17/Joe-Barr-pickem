import { freshYear } from "./test-supabase.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";

// Runs on every isolated workflow run (same gate as the weekly rehearsal).
const enabled = process.env.PICKEM_WEEKLY_REHEARSAL === "true"
  && process.env.PICKEM_TEST_DATABASE_CONFIRMATION === "isolated"
  && Boolean(process.env.PICKEM_TEST_DATABASE_URL);

async function one(client, sql, values = []) {
  const result = await client.query(sql, values);
  assert.equal(result.rowCount, 1, sql);
  return result.rows[0];
}

async function backdated(client, sql, values) {
  await client.query("set local session_replication_role = replica");
  try { return await client.query(sql, values); } finally { await client.query("set local session_replication_role = origin"); }
}

async function refuses(client, pattern, sql, values) {
  await client.query("savepoint refusal");
  await assert.rejects(client.query(sql, values), pattern);
  await client.query("rollback to savepoint refusal");
}

test("isolated score corrections: ESPN's different final is a review, confirmed on a second look, and only the Commissioner's tap changes the score", {
  skip: !enabled && "Set the isolated PICKEM_TEST_* variables with PICKEM_WEEKLY_REHEARSAL=true.",
}, async () => {
  const client = new pg.Client({ connectionString: process.env.PICKEM_TEST_DATABASE_URL });
  await client.connect();
  await client.query("begin");
  try {
    const token = `correction-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const season = await one(client, "insert into public.seasons(year, state) values ($1, 'regular_season') returning id", [await freshYear(client, 7000, 1000)]);
    const period = await one(client, "insert into public.scoring_periods(season_id, display_name, period_type, max_picks, status, display_order) values ($1, 'Correction week', 'regular', 3, 'active', 1) returning id", [season.id]);
    const teams = [];
    for (let index = 0; index < 2; index += 1) {
      teams.push(await one(client, "insert into public.teams(abbreviation, city, mascot, full_name) values ($1, 'Correction', $2, $3) returning id", [`${token.slice(-4)}${index}`.toUpperCase(), `Team ${index}`, `Correction ${index} ${token}`]));
    }
    const commissioner = await one(client, "insert into public.players(first_name, is_commissioner) values ($1, true) returning id", [`Correction ${token}`]);
    const game = await one(client, `
      insert into public.games(external_game_id, scoring_period_id, away_team_id, home_team_id, kickoff_at, line_lock_at)
      values ($1, $2, $3, $4, now() + interval '2 days', now() + interval '1 day') returning id
    `, [`${token}-g`, period.id, teams[0].id, teams[1].id]);
    await client.query("insert into public.game_lines(game_id, favorite_team_id, locked_spread, source, source_captured_at) values ($1, $2, 3.5, 'correction-test', clock_timestamp())", [game.id, teams[0].id]);
    await backdated(client, "update public.games set kickoff_at = now() - interval '4 days', line_lock_at = now() - interval '4 days 1 hour' where id = $1", [game.id]);
    await backdated(client, "insert into public.picks(player_id, scoring_period_id, game_id, selected_team_id) values ($1, $2, $3, $4)", [commissioner.id, period.id, game.id, teams[0].id]);
    await client.query("select * from public.record_verified_final($1, 24, 17, 'NFL.com', $2)", [game.id, commissioner.id]);
    const pick = async () => (await one(client, "select result from public.picks where game_id = $1", [game.id])).result;
    const scores = async () => { const row = await one(client, "select away_score, home_score from public.games where id = $1", [game.id]); return [row.away_score, row.home_score]; };
    const seen = async (away, home, minutes) => (await client.query("select * from public.note_score_correction_seen($1, $2, $3, now() + ($4 || ' minutes')::interval)", [game.id, away, home, String(minutes)])).rows[0] ?? null;
    assert.equal(await pick(), "win");

    assert.equal(await seen(24, 17, 0), null, "ESPN agreeing writes nothing");
    const first = await seen(20, 17, 0);
    assert.deepEqual([first.confirmed, first.needs_notice], [false, false], "one look is not enough");
    const second = await seen(20, 17, 11);
    assert.deepEqual([second.review_id, second.confirmed, second.needs_notice], [first.review_id, true, true], "the same score 11 minutes later is confirmed");
    assert.deepEqual(await scores(), [24, 17], "nothing changes on its own");

    await client.query("select public.keep_score_as_is($1, $2)", [first.review_id, commissioner.id]);
    assert.equal(await seen(20, 17, 20), null, "a kept score never asks again for the same ESPN score");
    await refuses(client, /already settled/, "select public.keep_score_as_is($1, $2)", [first.review_id, commissioner.id]);

    const other = await seen(21, 17, 30);
    assert.ok(other.review_id);
    assert.equal(await seen(24, 17, 31), null);
    assert.equal((await one(client, "select resolution from public.score_correction_reviews where id = $1", [other.review_id])).resolution, "withdrawn", "ESPN going back to the saved score withdraws it");

    const real = await seen(20, 18, 40);
    await seen(20, 18, 52);
    const applied = await one(client, "select * from public.apply_score_correction_review($1, $2)", [real.review_id, commissioner.id]);
    assert.equal(applied.ats_results_changed, 1);
    assert.deepEqual(await scores(), [20, 18]);
    assert.equal(await pick(), "loss", "the favorite now wins by 2 and does not cover 3.5");
    const review = await one(client, "select resolution, resolved_by from public.score_correction_reviews where id = $1", [real.review_id]);
    assert.deepEqual([review.resolution, review.resolved_by], ["applied", commissioner.id]);
    await refuses(client, /already settled/, "select * from public.apply_score_correction_review($1, $2)", [real.review_id, commissioner.id]);

    const stale = await seen(27, 18, 60);
    await backdated(client, "update public.games set home_score = 19 where id = $1", [game.id]);
    await refuses(client, /saved score changed/, "select * from public.apply_score_correction_review($1, $2)", [stale.review_id, commissioner.id]);
  } finally {
    await client.query("rollback");
    await client.end();
  }
});
