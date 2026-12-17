import { freshYear } from "./test-supabase.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";

// Competition parity audit (2026-12-17), part 2, against the isolated database: a bowl final ESPN changes is a review; it is confirmed by two
// looks 10+ minutes apart; Apply changes the score and regrades every graded pick on the bowl in one transaction (history and audit included);
// Keep as is never asks again for the same score; and nothing is applied twice, on a moved score, or after the champion is crowned.
const enabled = process.env.PICKEM_WEEKLY_REHEARSAL === "true"
  && process.env.PICKEM_TEST_DATABASE_CONFIRMATION === "isolated"
  && Boolean(process.env.PICKEM_TEST_DATABASE_URL);
const skip = !enabled && "Set the isolated PICKEM_TEST_* variables with PICKEM_WEEKLY_REHEARSAL=true.";
const HOUR = 60 * 60 * 1000;
const at = (offsetMs) => new Date(Date.now() + offsetMs).toISOString();
const one = async (client, sql, values) => (await client.query(sql, values)).rows[0];
async function refuses(client, name, sql, values, pattern) {
  await client.query(`savepoint ${name}`);
  await assert.rejects(() => client.query(sql, values), pattern, name);
  await client.query(`rollback to savepoint ${name}`);
}

// One bowl (home favored by 3.5), two players on opposite sides, played and graded 20-24: the favorite covers.
async function gradedBowl(client) {
  const token = `correction-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const player = async (name, commissioner = false) => (await one(client, "insert into public.players (first_name, is_commissioner) values ($1, $2) returning id", [`${name} ${token}`, commissioner])).id;
  const [A, B, commissioner] = [await player("Home picker"), await player("Away picker"), await player("Correction Commissioner", true)];
  const season = await one(client, "insert into public.bowl_pool_seasons (season_year, player_visible_at) values ($1, $2) returning id", [await freshYear(client, 5000, 4000, { table: "bowl_pool_seasons" }), at(-48 * HOUR)]);
  const team = async (side) => (await one(client, "insert into public.bowl_pool_teams (provider_team_id, display_name, short_name) values ($1, $1, 'X') returning id", [`${token}-${side}`])).id;
  const [away, home] = [await team("away"), await team("home")];
  const game = (await one(client, `insert into public.bowl_pool_games (season_id, provider_game_id, bowl_name, kickoff_at, line_lock_at, order_index, away_team_id, home_team_id)
    values ($1, $2, 'Correction', $3, $3, 1, $4, $5) returning id`, [season.id, `espn:${token}`, at(30 * HOUR), away, home])).id;
  await client.query("insert into public.bowl_pool_game_lines (game_id, favorite_team_id, source_spread, locked_spread, source, source_captured_at, locked_at) values ($1, $2, 3.5, 3.5, 'ESPN', clock_timestamp(), clock_timestamp())", [game, home]);
  for (const [playerId, side] of [[A, home], [B, away]]) {
    await client.query("select public.save_bowl_pool_submission($1, $2, true, $3::jsonb, 40)", [playerId, season.id, JSON.stringify([{ game_id: game, team_id: side }])]);
  }
  await client.query("set local session_replication_role = replica");
  await client.query("update public.bowl_pool_games set kickoff_at = $2, line_lock_at = $2, status = 'final', away_score = 20, home_score = 24, finalized_at = clock_timestamp() where id = $1", [game, at(-5 * HOUR)]);
  await client.query("set local session_replication_role = origin");
  await client.query("select public.grade_bowl_pool_final_picks(clock_timestamp())");
  const result = async (playerId) => (await one(client, "select pick.result from public.bowl_pool_picks pick join public.bowl_pool_entries entry on entry.id = pick.entry_id where entry.player_id = $1 and pick.game_id = $2", [playerId, game])).result;
  assert.deepEqual([await result(A), await result(B)], ["win", "loss"]);
  return { A, B, commissioner, season, game, result };
}
const seen = (client, game, away, home, minutesAgo) => one(client, "select * from public.note_bowl_score_correction_seen($1, $2, $3, clock_timestamp() - make_interval(mins => $4))", [game, away, home, minutesAgo]);

test("a corrected bowl final is confirmed by two looks, and Apply regrades every graded pick in one transaction", { skip }, async () => {
  const client = new pg.Client({ connectionString: process.env.PICKEM_TEST_DATABASE_URL });
  await client.connect();
  await client.query("begin");
  try {
    const { A, B, commissioner, game, result } = await gradedBowl(client);
    assert.equal(await seen(client, game, 20, 24, 30), undefined, "ESPN agreeing opens nothing");
    const first = await seen(client, game, 21, 24, 30);
    assert.deepEqual([first.confirmed, first.needs_notice], [false, false]);
    const second = await seen(client, game, 21, 24, 0);
    assert.deepEqual([second.review_id, second.confirmed, second.needs_notice], [first.review_id, true, true]);

    await refuses(client, "not_commissioner", "select * from public.apply_bowl_score_correction_review($1, $2)", [first.review_id, A], /Commissioner access is required/);
    const applied = await one(client, "select * from public.apply_bowl_score_correction_review($1, $2)", [first.review_id, commissioner]);
    assert.deepEqual([applied.picks_regraded, applied.results_changed], [2, 2]);
    assert.deepEqual([await result(A), await result(B)], ["loss", "win"], "21-24: the favorite no longer covers 3.5");
    assert.deepEqual(await one(client, "select away_score, home_score from public.bowl_pool_games where id = $1", [game]), { away_score: 21, home_score: 24 });
    const receipts = (await client.query("select result from public.bowl_pool_game_results where game_id = $1 order by result", [game])).rows.map((row) => row.result);
    assert.deepEqual(receipts, ["loss", "win"], "the result receipts follow");
    const regraded = (await client.query("select details->>'result' as result from public.bowl_pool_pick_history history join public.bowl_pool_picks pick on pick.id = history.pick_id where pick.game_id = $1 and history.action = 'graded' order by history.created_at", [game])).rows;
    assert.equal(regraded.length, 4, "each pick's history shows its first grade and its new one");
    const audit = await one(client, "select details from public.audit_logs where action = 'bowl_final_score_corrected' and entity_id = $1", [game]);
    assert.deepEqual([audit.details.prior_away_score, audit.details.corrected_away_score, audit.details.results_changed], [20, 21, 2]);
    await refuses(client, "twice", "select * from public.apply_bowl_score_correction_review($1, $2)", [first.review_id, commissioner], /already settled/);
  } finally {
    await client.query("rollback");
    await client.end();
  }
});

test("Keep as is never asks again for the same score; a moved score or a crowned champion refuses Apply", { skip }, async () => {
  const client = new pg.Client({ connectionString: process.env.PICKEM_TEST_DATABASE_URL });
  await client.connect();
  await client.query("begin");
  try {
    const { A, B, commissioner, season, game } = await gradedBowl(client);
    const review = await seen(client, game, 21, 24, 30);
    await client.query("select public.keep_bowl_score_as_is($1, $2)", [review.review_id, commissioner]);
    assert.equal(await seen(client, game, 21, 24, 0), undefined, "the same ESPN score is not asked again");
    assert.ok(await one(client, "select 1 as kept from public.audit_logs where action = 'bowl_score_correction_kept' and entity_id = $1", [game]));

    const moved = await seen(client, game, 27, 24, 30);
    await client.query("set local session_replication_role = replica");
    await client.query("update public.bowl_pool_games set away_score = 17 where id = $1", [game]);
    await client.query("set local session_replication_role = origin");
    await refuses(client, "moved", "select * from public.apply_bowl_score_correction_review($1, $2)", [moved.review_id, commissioner], /saved score changed/);
    await client.query("set local session_replication_role = replica");
    await client.query("update public.bowl_pool_games set away_score = 20 where id = $1", [game]);
    await client.query("set local session_replication_role = origin");

    await client.query("set local session_replication_role = replica");
    await client.query("insert into public.bowl_pool_championships (season_id, player_id, wins, championship_total_guess, final_total_difference) values ($1, $2, 1, 40, 0)", [season.id, A]);
    await client.query("set local session_replication_role = origin");
    await refuses(client, "crowned", "select * from public.apply_bowl_score_correction_review($1, $2)", [moved.review_id, commissioner], /champion is already crowned/);
    void B;
  } finally {
    await client.query("rollback");
    await client.end();
  }
});
