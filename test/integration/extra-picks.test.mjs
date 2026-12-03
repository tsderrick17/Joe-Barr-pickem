import assert from "node:assert/strict";
import test from "node:test";
import { createIsolatedClients, isolatedTestConfig, testToken, freshYear } from "./test-supabase.mjs";

// Extra picks (owner, 2026-11-29), on the disposable test database only: the Commissioner raises one player's limit for one regular-season
// week by 1 to 3; the player may then pick that many more (and nobody else may), they grade like any pick, and the extras can be taken back
// or cut only while the player has not used them. Every give and take-back is audited.
const config = isolatedTestConfig();
const skip = !config && "Set the isolated PICKEM_TEST_SUPABASE_* variables to run database integration tests.";
const HOUR = 60 * 60 * 1000;
const at = (ms) => new Date(Date.now() + ms).toISOString();

async function regularWeek(admin, token, games) {
  const year = await freshYear(admin, 8000, 900);
  const { data: season, error: seasonError } = await admin.from("seasons").insert({ year, state: "regular_season" }).select("id").single();
  assert.equal(seasonError, null, seasonError?.message);
  const { data: period, error: periodError } = await admin.from("scoring_periods")
    .insert({ season_id: season.id, display_name: "Week 9", period_type: "regular", max_picks: 2, status: "active", display_order: 9 }).select("id").single();
  assert.equal(periodError, null, periodError?.message);
  const { data: teams, error: teamsError } = await admin.from("teams")
    .insert(Array.from({ length: games * 2 }, (_, index) => ({ abbreviation: `X${index}${token.slice(-2)}`.slice(0, 5), city: "Extra", mascot: `Team ${index}`, full_name: `Extra ${token} ${index}` }))).select("id");
  assert.equal(teamsError, null, teamsError?.message);
  const teamIds = teams.map((team) => team.id);
  const list = [];
  for (let index = 0; index < games; index += 1) {
    const kickoff = at((2 + index) * HOUR);
    const { data: game, error } = await admin.from("games")
      .insert({ external_game_id: `${token}-${index}`, scoring_period_id: period.id, away_team_id: teamIds[index * 2], home_team_id: teamIds[index * 2 + 1], kickoff_at: kickoff, line_lock_at: kickoff })
      .select("id").single();
    assert.equal(error, null, error?.message);
    list.push({ id: game.id, away: teamIds[index * 2], home: teamIds[index * 2 + 1] });
  }
  return { seasonId: season.id, period, teamIds, games: list };
}

// Inactive, so a season test running alongside that reads every active player never finds one of these mid-delete. (Extra picks are for an
// active player, so the one given them is switched on for its own test.)
const newPlayer = async (admin, name, active = false) => { const { data, error } = await admin.from("players").insert({ first_name: name, active }).select("id").single(); assert.equal(error, null, error?.message); return data.id; };
const save = (admin, playerId, periodId, picks) => admin.rpc("replace_unlocked_picks", { target_player_id: playerId, target_scoring_period_id: periodId, replacement_picks: picks });
const take = (game) => ({ game_id: game.id, selected_team_id: game.away });
const give = (admin, playerId, periodId, extra, reason = "Bills-Bengals was abandoned") => admin.rpc("grant_extra_picks", { target_player_id: playerId, target_scoring_period_id: periodId, extra_pick_count: extra, grant_reason: reason });

test("extra picks raise one player's limit for one week, optionally, and only while given", { skip }, async () => {
  const { admin } = createIsolatedClients(config);
  const token = testToken();
  const playerIds = [];
  let setup;
  try {
    setup = await regularWeek(admin, token, 4);
    const { period, games } = setup;
    const lucky = await newPlayer(admin, `Lucky ${token}`, true), other = await newPlayer(admin, `Other ${token}`, true);
    playerIds.push(lucky, other);

    // The week's limit is two for everyone.
    assert.equal((await admin.rpc("pick_limit_for", { target_player_id: lucky, target_scoring_period_id: period.id })).data, 2);
    assert.match((await save(admin, lucky, period.id, games.slice(0, 3).map(take))).error?.message ?? "", /maximum number of picks/);

    // Given one extra: three picks for that player, still two for everyone else.
    const granted = await give(admin, lucky, period.id, 1);
    assert.equal(granted.error, null, granted.error?.message);
    assert.deepEqual([granted.data[0].granted_extra, granted.data[0].new_limit, granted.data[0].previous_extra], [1, 3, 0]);
    assert.equal((await admin.rpc("pick_limit_for", { target_player_id: lucky, target_scoring_period_id: period.id })).data, 3);
    assert.equal((await admin.rpc("pick_limit_for", { target_player_id: other, target_scoring_period_id: period.id })).data, 2);
    assert.equal((await save(admin, lucky, period.id, games.slice(0, 3).map(take))).error, null);
    assert.match((await save(admin, lucky, period.id, games.map(take))).error?.message ?? "", /maximum number of picks/);
    assert.match((await save(admin, other, period.id, games.slice(0, 3).map(take))).error?.message ?? "", /maximum number of picks/);

    // The extras are optional: two picks still save.
    assert.equal((await save(admin, other, period.id, games.slice(0, 2).map(take))).error, null);

    // Used, so they cannot be taken back, and cannot be cut below what is picked; a bigger allowance can still be given.
    assert.match((await admin.rpc("remove_extra_picks", { target_player_id: lucky, target_scoring_period_id: period.id })).error?.message ?? "", /already used/);
    const bigger = await give(admin, lucky, period.id, 2, "and a second one");
    assert.equal(bigger.error, null, bigger.error?.message);
    assert.deepEqual([bigger.data[0].new_limit, bigger.data[0].previous_extra], [4, 1]);
    assert.equal((await save(admin, lucky, period.id, games.map(take))).error, null);
    assert.match((await give(admin, lucky, period.id, 1, "too few")).error?.message ?? "", /already has 4 picks/);

    // Every give is audited, with the reason.
    const { data: audit } = await admin.from("audit_logs").select("details").eq("entity_type", "player").eq("entity_id", lucky).eq("action", "extra_picks_granted").order("created_at");
    assert.deepEqual(audit.map((row) => [row.details.extra_picks, row.details.previous_extra_picks, row.details.reason]), [[1, 0, "Bills-Bengals was abandoned"], [2, 1, "and a second one"]]);
  } finally {
    if (setup) await admin.from("seasons").delete().eq("id", setup.seasonId);
    if (playerIds.length) await admin.from("players").delete().in("id", playerIds);
    if (setup) await admin.from("teams").delete().in("id", setup.teamIds);
  }
});

test("extra picks are 1 to 3, with a reason, for an active player in an open regular-season week, and can be taken back until used", { skip }, async () => {
  const { admin } = createIsolatedClients(config);
  const token = testToken();
  const playerIds = [];
  let setup;
  try {
    setup = await regularWeek(admin, token, 3);
    const { period, games } = setup;
    const player = await newPlayer(admin, `Given ${token}`, true), benched = await newPlayer(admin, `Benched ${token}`);
    playerIds.push(player, benched);

    assert.match((await give(admin, player, period.id, 0)).error?.message ?? "", /1, 2 or 3/);
    assert.match((await give(admin, player, period.id, 4)).error?.message ?? "", /1, 2 or 3/);
    assert.match((await give(admin, player, period.id, 1, "   ")).error?.message ?? "", /Say why/);
    assert.match((await give(admin, benched, period.id, 1)).error?.message ?? "", /active player/);
    assert.equal((await admin.from("pick_allowances").select("id").eq("scoring_period_id", period.id)).data.length, 0, "nothing was recorded by the refusals");

    // A playoff round, and a completed week, are not for extras.
    const { data: round } = await admin.from("scoring_periods").insert({ season_id: setup.seasonId, display_name: "Wild Card", period_type: "playoff", max_picks: 6, status: "upcoming", display_order: 19 }).select("id").single();
    assert.match((await give(admin, player, round.id, 1)).error?.message ?? "", /regular-season/);
    // (A finished week cannot be reopened, so it is a week of its own.)
    const { data: done, error: doneError } = await admin.from("scoring_periods").insert({ season_id: setup.seasonId, display_name: "Week 8", period_type: "regular", max_picks: 2, status: "complete", display_order: 8 }).select("id").single();
    assert.equal(doneError, null, doneError?.message);
    assert.match((await give(admin, player, done.id, 1)).error?.message ?? "", /already complete/);

    // Given, then taken back while unused: the limit is two again, and taking back nothing is a no-op.
    assert.equal((await give(admin, player, period.id, 3)).error, null);
    assert.equal((await save(admin, player, period.id, games.map(take))).error, null);
    assert.equal((await save(admin, player, period.id, [take(games[0])])).error, null);
    const removed = await admin.rpc("remove_extra_picks", { target_player_id: player, target_scoring_period_id: period.id });
    assert.equal(removed.error, null, removed.error?.message);
    assert.equal(removed.data, true);
    assert.equal((await admin.rpc("pick_limit_for", { target_player_id: player, target_scoring_period_id: period.id })).data, 2);
    assert.equal((await admin.rpc("remove_extra_picks", { target_player_id: player, target_scoring_period_id: period.id })).data, false);
    assert.match((await save(admin, player, period.id, games.map(take))).error?.message ?? "", /maximum number of picks/);
    const { data: audit } = await admin.from("audit_logs").select("action").eq("entity_type", "player").eq("entity_id", player).in("action", ["extra_picks_granted", "extra_picks_removed"]).order("created_at");
    assert.deepEqual(audit.map((row) => row.action), ["extra_picks_granted", "extra_picks_removed"]);
  } finally {
    if (setup) await admin.from("seasons").delete().eq("id", setup.seasonId);
    if (playerIds.length) await admin.from("players").delete().in("id", playerIds);
    if (setup) await admin.from("teams").delete().in("id", setup.teamIds);
  }
});
