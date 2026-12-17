import { freshYear } from "./test-supabase.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";

// Competition parity audit (2026-12-17), part 3, against the isolated database: a Pick'em or Survivor save that changes a pick writes one
// permanent row naming each game's team before and after; a save that changes nothing writes none; the record cannot be edited or removed,
// and the annual turnover's prune leaves it alone. The unused pick_history table is gone.
const enabled = process.env.PICKEM_WEEKLY_REHEARSAL === "true"
  && process.env.PICKEM_TEST_DATABASE_CONFIRMATION === "isolated"
  && Boolean(process.env.PICKEM_TEST_DATABASE_URL);
const skip = !enabled && "Set the isolated PICKEM_TEST_* variables with PICKEM_WEEKLY_REHEARSAL=true.";
const HOUR = 60 * 60 * 1000;
const at = (offsetMs) => new Date(Date.now() + offsetMs).toISOString();
const one = async (client, sql, values) => (await client.query(sql, values)).rows[0];

test("each Pick'em and Survivor change is recorded for good; an unchanged save records nothing", { skip }, async () => {
  const client = new pg.Client({ connectionString: process.env.PICKEM_TEST_DATABASE_URL });
  await client.connect();
  await client.query("begin");
  try {
    const token = Math.random().toString(36).slice(2, 5).toUpperCase();
    const season = await one(client, "insert into public.seasons (year, state) values ($1, 'regular_season') returning id", [await freshYear(client, 3300, 300)]);
    const period = await one(client, "insert into public.scoring_periods (season_id, display_name, period_type, max_picks, status, display_order) values ($1, 'History week', 'regular', 2, 'active', 1) returning id", [season.id]);
    const team = async (side) => (await one(client, "insert into public.teams (abbreviation, city, mascot, full_name) values ($1, 'History', $2, $3) returning id", [`${side}${token}`, side, `History ${token} ${side}`])).id;
    const game = async (index) => {
      const [away, home] = [await team(`A${index}`), await team(`H${index}`)];
      const row = await one(client, "insert into public.games (external_game_id, scoring_period_id, away_team_id, home_team_id, kickoff_at, line_lock_at) values ($1, $2, $3, $4, $5, $5) returning id",
        [`history-${token}-${index}-${Date.now()}`, period.id, away, home, at((index + 2) * HOUR)]);
      return { id: row.id, away, home };
    };
    const [first, second, third] = [await game(1), await game(2), await game(3)];
    const player = (await one(client, "insert into public.players (first_name, active) values ($1, false) returning id", [`History ${token}`])).id;
    const entry = (await one(client, "insert into public.survivor_entries (player_id, season_id) values ($1, $2) returning id", [player, season.id])).id;
    const saveAts = (picks) => client.query("select public.replace_unlocked_picks($1, $2, $3::jsonb)", [player, period.id, JSON.stringify(picks.map(([g, t]) => ({ game_id: g, selected_team_id: t })))]);
    const saveSurvivor = (pick) => client.query("select public.replace_unlocked_survivor_pick($1, $2, $3::jsonb)", [entry, period.id, pick ? JSON.stringify({ game_id: pick[0], selected_team_id: pick[1] }) : null]);
    const changes = async (action) => (await client.query("select details from public.audit_logs where action = $1 and entity_id = $2 order by created_at, id", [action, period.id])).rows.map((row) => row.details.changes);

    await saveAts([[first.id, first.away], [second.id, second.home]]);
    await saveAts([[first.id, first.away], [second.id, second.home]]);   // the same slate again
    await saveAts([[first.id, first.home], [third.id, third.away]]);     // one flipped side, one game swapped
    const ats = await changes("ats_pick_changes");
    assert.equal(ats.length, 2, "two saves changed something; the repeat wrote nothing");
    assert.deepEqual(new Set(ats[0].map((change) => `${change.game_id}:${change.from_team_id}>${change.to_team_id}`)),
      new Set([`${first.id}:null>${first.away}`, `${second.id}:null>${second.home}`]));
    assert.deepEqual(new Set(ats[1].map((change) => `${change.game_id}:${change.from_team_id}>${change.to_team_id}`)),
      new Set([`${first.id}:${first.away}>${first.home}`, `${second.id}:${second.home}>null`, `${third.id}:null>${third.away}`]));

    await saveSurvivor([first.id, first.away]);
    await saveSurvivor([first.id, first.away]);
    await saveSurvivor([second.id, second.away]);
    await saveSurvivor(null);
    const survivor = await changes("survivor_pick_changes");
    assert.deepEqual(survivor.map((list) => list.map((change) => [change.game_id, change.from_team_id, change.to_team_id]).sort()), [
      [[first.id, null, first.away]],
      [[first.id, first.away, null], [second.id, null, second.away]].sort(),
      [[second.id, second.away, null]],
    ]);
    const actor = await one(client, "select actor_player_id, details->>'survivor_entry_id' as entry from public.audit_logs where action = 'survivor_pick_changes' and entity_id = $1 limit 1", [period.id]);
    assert.deepEqual(actor, { actor_player_id: player, entry });

    // The record cannot be edited or removed, even inside the certified turnover's prune.
    await client.query("savepoint edit");
    await assert.rejects(() => client.query("update public.audit_logs set details = '{}'::jsonb where action = 'ats_pick_changes' and entity_id = $1", [period.id]));
    await client.query("rollback to savepoint edit");
    await client.query("savepoint prune");
    await client.query("select set_config('pickem.certified_turnover', 'on', true)");
    await assert.rejects(() => client.query("delete from public.audit_logs where action = 'ats_pick_changes' and entity_id = $1", [period.id]));
    await client.query("rollback to savepoint prune");

    assert.equal((await one(client, "select to_regclass('public.pick_history') as name")).name, null, "the unused pick_history table is gone");
  } finally {
    await client.query("rollback");
    await client.end();
  }
});
