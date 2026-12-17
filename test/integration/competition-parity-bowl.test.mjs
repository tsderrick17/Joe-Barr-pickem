import { freshYear } from "./test-supabase.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";

// Competition parity audit (2026-12-17), Bowl Pool part, against the isolated database: every locked Bowl line leaves one history row whichever
// step locked it; a locked line (Bowl or NFL) cannot change; the Bowl pick history only grows; and the Commissioner gets no Bowl date exceptions.
const enabled = process.env.PICKEM_WEEKLY_REHEARSAL === "true"
  && process.env.PICKEM_TEST_DATABASE_CONFIRMATION === "isolated"
  && Boolean(process.env.PICKEM_TEST_DATABASE_URL);
const skip = !enabled && "Set the isolated PICKEM_TEST_* variables with PICKEM_WEEKLY_REHEARSAL=true.";
const HOUR = 60 * 60 * 1000;
const at = (offsetMs) => new Date(Date.now() + offsetMs).toISOString();

async function inTransaction(run) {
  const client = new pg.Client({ connectionString: process.env.PICKEM_TEST_DATABASE_URL });
  await client.connect();
  await client.query("begin");
  try { await run(client); } finally { await client.query("rollback"); await client.end(); }
}
const one = async (client, sql, values) => (await client.query(sql, values)).rows[0];
async function refuses(client, name, sql, values, pattern) {
  await client.query(`savepoint ${name}`);
  await assert.rejects(() => client.query(sql, values), pattern, name);
  await client.query(`rollback to savepoint ${name}`);
}

async function bowlSeason(client, { visibleAt = at(-24 * HOUR), firstKickoffAt = null } = {}) {
  const token = `parity-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const season = await one(client, "insert into public.bowl_pool_seasons (season_year, player_visible_at, first_kickoff_at) values ($1, $2, $3) returning id",
    [await freshYear(client, 5000, 4000, { table: "bowl_pool_seasons" }), visibleAt, firstKickoffAt]);
  const team = async (name) => (await one(client, "insert into public.bowl_pool_teams (provider_team_id, display_name, short_name) values ($1, $1, 'X') returning id", [`${token}-${name}`])).id;
  const game = async (index, kickoffHours) => {
    const [away, home] = [await team(`a${index}`), await team(`h${index}`)];
    const id = (await one(client, `insert into public.bowl_pool_games (season_id, provider_game_id, bowl_name, kickoff_at, line_lock_at, order_index, away_team_id, home_team_id)
      values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`, [season.id, `${token}-g${index}`, `Parity Bowl ${index}`, at(kickoffHours * HOUR), at((kickoffHours - 6) * HOUR), index, away, home])).id;
    return { id, away, home };
  };
  const player = async (name, commissioner = false) => (await one(client, "insert into public.players (first_name, is_commissioner) values ($1, $2) returning id", [`${name} ${token}`, commissioner])).id;
  return { season, game, player };
}
const historyCount = async (client, gameId) => Number((await one(client, "select count(*) from public.bowl_pool_spread_history where game_id = $1", [gameId])).count);

test("a Bowl line is recorded once when it locks, whichever step locks it", { skip }, () => inTransaction(async (client) => {
  const { game } = await bowlSeason(client);
  // The schedule pull, after the lock time: the line is saved already locked.
  const pulled = await game(1, 30);
  await client.query("insert into public.bowl_pool_game_lines (game_id, favorite_team_id, source_spread, locked_spread, source, source_captured_at, locked_at) values ($1, $2, 3.5, 3.5, 'ESPN', clock_timestamp(), clock_timestamp())", [pulled.id, pulled.home]);
  assert.equal(await historyCount(client, pulled.id), 1);
  const row = await one(client, "select favorite_team_id, source_spread::float, pool_spread::float, source from public.bowl_pool_spread_history where game_id = $1", [pulled.id]);
  assert.deepEqual(row, { favorite_team_id: pulled.home, source_spread: 3.5, pool_spread: 3.5, source: "ESPN" });
  // The lock step: a preliminary line, then locked; a preliminary line alone is not recorded, and nothing records it twice.
  const locked = await game(2, 54);
  await client.query("insert into public.bowl_pool_game_lines (game_id, favorite_team_id, source_spread, locked_spread, source, source_captured_at, locked_at) values ($1, $2, 7, 7, 'ESPN', clock_timestamp(), null)", [locked.id, locked.away]);
  assert.equal(await historyCount(client, locked.id), 0, "a preliminary line is not official yet");
  await client.query("update public.bowl_pool_game_lines set locked_spread = 7.5, source_spread = 7.5 where game_id = $1", [locked.id]);
  assert.equal(await historyCount(client, locked.id), 0);
  await client.query("update public.bowl_pool_game_lines set locked_at = clock_timestamp() where game_id = $1 and locked_at is null", [locked.id]);
  assert.equal(await historyCount(client, locked.id), 1);
  assert.equal(Number((await one(client, "select pool_spread from public.bowl_pool_spread_history where game_id = $1", [locked.id])).pool_spread), 7.5, "the line as it locked");
  await client.query("update public.bowl_pool_game_lines set locked_at = clock_timestamp() where game_id = $1 and locked_at is null", [locked.id]);
  assert.equal(await historyCount(client, locked.id), 1, "a repeat lock adds nothing");
}));

test("a locked line cannot change, Bowl or NFL, except inside an audited correction; an NFL line can still be removed for a rescheduled game", { skip }, () => inTransaction(async (client) => {
  const { game } = await bowlSeason(client);
  const bowl = await game(1, 30);
  await client.query("insert into public.bowl_pool_game_lines (game_id, favorite_team_id, source_spread, locked_spread, source, source_captured_at, locked_at) values ($1, $2, 3.5, 3.5, 'ESPN', clock_timestamp(), clock_timestamp())", [bowl.id, bowl.home]);
  await refuses(client, "bowl_spread", "update public.bowl_pool_game_lines set locked_spread = 10.5, source_spread = 10.5 where game_id = $1", [bowl.id], /A locked line cannot be changed/);
  await refuses(client, "bowl_favorite", "update public.bowl_pool_game_lines set favorite_team_id = $2 where game_id = $1", [bowl.id, bowl.away], /A locked line cannot be changed/);
  await refuses(client, "bowl_unlock", "update public.bowl_pool_game_lines set locked_at = null where game_id = $1", [bowl.id], /A locked line cannot be changed/);
  await client.query("update public.bowl_pool_game_lines set manual_override = true where game_id = $1", [bowl.id]);

  const token = Math.random().toString(36).slice(2, 5).toUpperCase();
  const season = await one(client, "insert into public.seasons (year, state) values ($1, 'regular_season') returning id", [await freshYear(client, 3300, 300)]);
  const period = await one(client, "insert into public.scoring_periods (season_id, display_name, period_type, max_picks, status, display_order) values ($1, 'Parity week', 'regular', 2, 'upcoming', 1) returning id", [season.id]);
  const team = async (side) => (await one(client, "insert into public.teams (abbreviation, city, mascot, full_name) values ($1, 'Parity', $2, $3) returning id", [`${side}${token}`, side, `Parity ${token} ${side}`])).id;
  const [away, home] = [await team("Q"), await team("Z")];
  const nfl = await one(client, "insert into public.games (external_game_id, scoring_period_id, away_team_id, home_team_id, kickoff_at, line_lock_at) values ($1, $2, $3, $4, $5, $6) returning id",
    [`parity-${token}-${Date.now()}`, period.id, away, home, at(30 * HOUR), at(-HOUR)]);
  await client.query("insert into public.game_lines (game_id, favorite_team_id, locked_spread, source, source_captured_at, locked_at) values ($1, $2, 3.5, 'The Odds API', clock_timestamp(), clock_timestamp())", [nfl.id, home]);
  await refuses(client, "nfl_spread", "update public.game_lines set locked_spread = 6.5 where game_id = $1", [nfl.id], /A locked line cannot be changed/);
  await client.query("update public.game_lines set manual_override = true where game_id = $1", [nfl.id]);   // NFL lines have no source_spread: the guard still reads them
  await client.query("savepoint correction");
  await client.query("select set_config('pickem.line_correction', 'on', true)");
  await client.query("update public.game_lines set locked_spread = 4.5 where game_id = $1", [nfl.id]);
  await client.query("select set_config('pickem.line_correction', '', true)");
  assert.equal(Number((await one(client, "select locked_spread from public.game_lines where game_id = $1", [nfl.id])).locked_spread), 4.5);
  await client.query("delete from public.game_lines where game_id = $1", [nfl.id]);
  assert.equal((await client.query("select 1 from public.game_lines where game_id = $1", [nfl.id])).rowCount, 0, "a rescheduled game's line is removed and locks again later");
}));

test("the Bowl pick history only grows, and clearing a pick still works", { skip }, () => inTransaction(async (client) => {
  const { season, game, player } = await bowlSeason(client);
  const g = await game(1, 30);
  const A = await player("Parity A");
  const save = (picks) => client.query("select public.save_bowl_pool_submission($1, $2, true, $3::jsonb, null)", [A, season.id, JSON.stringify(picks)]);
  await save([{ game_id: g.id, team_id: g.home }]);
  await save([{ game_id: g.id, team_id: g.away }]);
  await save([]);
  const actions = (await client.query(`select history.action, history.pick_id, history.details from public.bowl_pool_pick_history history
    join public.bowl_pool_entries entry on entry.id = history.entry_id where entry.player_id = $1 order by history.created_at, history.action`, [A])).rows;
  assert.deepEqual(actions.map((row) => row.action).sort(), ["changed", "cleared", "created"]);
  const created = actions.find((row) => row.action === "created");
  assert.ok(created.pick_id, "the history keeps the cleared pick's id: the foreign key that blanked it is gone");
  const historyId = (await one(client, "select history.id from public.bowl_pool_pick_history history join public.bowl_pool_entries entry on entry.id = history.entry_id where entry.player_id = $1 limit 1", [A])).id;
  await refuses(client, "history_update", "update public.bowl_pool_pick_history set action = 'voided' where id = $1", [historyId], /append-only/);
  await refuses(client, "history_delete", "delete from public.bowl_pool_pick_history where id = $1", [historyId], /append-only/);
}));

test("the Commissioner gets no Bowl date exceptions: no early entry, no opt-out after the first kickoff", { skip }, () => inTransaction(async (client) => {
  const early = await bowlSeason(client, { visibleAt: at(24 * HOUR) });
  const commissioner = await early.player("Parity Commissioner", true);
  await refuses(client, "early_entry", "select public.save_bowl_pool_submission($1, $2, true, '[]'::jsonb, null)", [commissioner, early.season.id], /opens December 7/);

  const started = await bowlSeason(client, { visibleAt: at(-48 * HOUR) });
  const g = await started.game(1, 30);
  const C = await started.player("Parity Commissioner 2", true);
  await client.query("select public.save_bowl_pool_submission($1, $2, true, $3::jsonb, null)", [C, started.season.id, JSON.stringify([{ game_id: g.id, team_id: g.home }])]);
  await client.query("update public.bowl_pool_seasons set first_kickoff_at = $2 where id = $1", [started.season.id, at(-HOUR)]);
  await refuses(client, "late_opt_out", "select public.save_bowl_pool_submission($1, $2, false, '[]'::jsonb, null)", [C, started.season.id], /opt-out closed at the first kickoff/);
  const late = await started.player("Parity Commissioner 3", true);
  await refuses(client, "late_seat", "select public.save_bowl_pool_submission($1, $2, true, '[]'::jsonb, null)", [late, started.season.id], /closed at the first kickoff/);
}));
