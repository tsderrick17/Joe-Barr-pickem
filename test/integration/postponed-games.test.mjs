import assert from "node:assert/strict";
import test from "node:test";
import { createIsolatedClients, isolatedTestConfig, testToken, freshYear } from "./test-supabase.mjs";

// Postponed NFL games (owner, 2026-11-29), on the disposable test database only: a postponed game's picks stay pending and open (kept, or
// swapped off), nobody newly picks it, a reschedule inside its week puts it back, a cancellation voids and undo restores, and a week hands
// off past a game still postponed, voiding its picks rather than waiting.
const config = isolatedTestConfig();
const skip = !config && "Set the isolated PICKEM_TEST_SUPABASE_* variables to run database integration tests.";
const HOUR = 60 * 60 * 1000;
const at = (ms) => new Date(Date.now() + ms).toISOString();

async function regularWeek(admin, token, kickoffs) {
  const year = await freshYear(admin, 8000, 900);
  const { data: season, error: seasonError } = await admin.from("seasons").insert({ year, state: "regular_season" }).select("id").single();
  assert.equal(seasonError, null, seasonError?.message);
  const { data: period, error: periodError } = await admin.from("scoring_periods")
    .insert({ season_id: season.id, display_name: "Week 9", period_type: "regular", max_picks: 2, status: "active", display_order: 9 }).select("id").single();
  assert.equal(periodError, null, periodError?.message);
  const { data: teams, error: teamsError } = await admin.from("teams")
    .insert(kickoffs.flatMap((_, index) => [0, 1].map((side) => ({ abbreviation: `P${index}${side}${token.slice(-2)}`.slice(0, 5), city: "Postponed", mascot: `Team ${index}${side}`, full_name: `Postponed ${token} ${index}${side}` })))).select("id");
  assert.equal(teamsError, null, teamsError?.message);
  const teamIds = teams.map((team) => team.id);
  const games = [];
  for (const [index, kickoff] of kickoffs.entries()) {
    const { data: game, error } = await admin.from("games")
      .insert({ external_game_id: `${token}-${index}`, scoring_period_id: period.id, away_team_id: teamIds[index * 2], home_team_id: teamIds[index * 2 + 1], kickoff_at: kickoff, line_lock_at: kickoff })
      .select("id, gameweek_key").single();
    assert.equal(error, null, error?.message);
    games.push({ id: game.id, away: teamIds[index * 2], home: teamIds[index * 2 + 1], gameweekKey: game.gameweek_key });
  }
  return { seasonId: season.id, period, teamIds, games };
}

// Inactive, so a season test running alongside that reads every active player never finds one of these mid-delete.
const newPlayer = async (admin, name) => { const { data, error } = await admin.from("players").insert({ first_name: name, active: false }).select("id").single(); assert.equal(error, null, error?.message); return data.id; };
const save = (admin, playerId, periodId, picks) => admin.rpc("replace_unlocked_picks", { target_player_id: playerId, target_scoring_period_id: periodId, replacement_picks: picks });
const results = async (admin, playerId, periodId) => {
  const { data, error } = await admin.from("picks").select("game_id, result").eq("player_id", playerId).eq("scoring_period_id", periodId);
  assert.equal(error, null, error?.message);
  return Object.fromEntries(data.map((row) => [row.game_id, row.result]));
};

test("a postponed game's picks stay pending and open: kept, or swapped off; nobody newly picks it; a reschedule in its week puts it back", { skip }, async () => {
  const { admin } = createIsolatedClients(config);
  const token = testToken();
  const playerIds = [];
  let setup;
  try {
    setup = await regularWeek(admin, token, [at(2 * HOUR), at(3 * HOUR), at(4 * HOUR)]);
    const { period, games: [postponed, later, other] } = setup;
    const keeper = await newPlayer(admin, `Keeper ${token}`), mover = await newPlayer(admin, `Mover ${token}`), latecomer = await newPlayer(admin, `Late ${token}`);
    playerIds.push(keeper, mover, latecomer);
    for (const playerId of [keeper, mover]) assert.equal((await save(admin, playerId, period.id, [{ game_id: postponed.id, selected_team_id: postponed.away }, { game_id: later.id, selected_team_id: later.away }])).error, null);

    // The game kicks off, then is postponed: its picks stay pending (not void).
    assert.equal((await admin.from("games").update({ kickoff_at: at(-30 * 60 * 1000), line_lock_at: at(-30 * 60 * 1000) }).eq("id", postponed.id)).error, null);
    const recorded = await admin.rpc("record_game_disruption", { target_game_id: postponed.id, disruption_status: "postponed" });
    assert.equal(recorded.error, null, recorded.error?.message);
    assert.equal(recorded.data[0].ats_voided, 0);
    assert.deepEqual(await results(admin, keeper, period.id), { [postponed.id]: "pending", [later.id]: "pending" });
    assert.equal((await admin.rpc("void_disrupted_picks")).data[0].ats_voided, 0, "the regular sweep leaves a postponed game's picks alone");

    // Kept: the same ticket saves again although that game's kickoff has passed.
    assert.equal((await save(admin, keeper, period.id, [{ game_id: postponed.id, selected_team_id: postponed.away }, { game_id: later.id, selected_team_id: later.away }])).error, null);
    assert.deepEqual(await results(admin, keeper, period.id), { [postponed.id]: "pending", [later.id]: "pending" });
    // Swapped: the pick moves to a game that has not kicked off.
    assert.equal((await save(admin, mover, period.id, [{ game_id: other.id, selected_team_id: other.home }, { game_id: later.id, selected_team_id: later.away }])).error, null);
    assert.deepEqual(await results(admin, mover, period.id), { [other.id]: "pending", [later.id]: "pending" });
    // Nobody newly picks a postponed game, nor flips to its other side.
    assert.match((await save(admin, latecomer, period.id, [{ game_id: postponed.id, selected_team_id: postponed.home }])).error?.message ?? "", /no longer open/);

    // Rescheduled inside its own pool week: a normal game again, its picks standing.
    const newKickoff = at(20 * 60 * 1000);
    const { data: week } = await admin.rpc("nfl_gameweek_key", { value: newKickoff });
    if (week === postponed.gameweekKey) {
      const moved = await admin.rpc("reschedule_game_atomically", { target_game_id: postponed.id, revised_kickoff_at: newKickoff, revised_line_lock_at: at(-60 * 1000) });
      assert.equal(moved.error, null, moved.error?.message);
      const { data: game } = await admin.from("games").select("status").eq("id", postponed.id).single();
      assert.equal(game.status, "scheduled");
      assert.equal((await save(admin, latecomer, period.id, [{ game_id: postponed.id, selected_team_id: postponed.home }])).error, null, "pickable again until its new kickoff");
      assert.equal((await results(admin, keeper, period.id))[postponed.id], "pending");
    }
  } finally {
    if (setup) await admin.from("seasons").delete().eq("id", setup.seasonId);
    if (playerIds.length) await admin.from("players").delete().in("id", playerIds);
    if (setup) await admin.from("teams").delete().in("id", setup.teamIds);
  }
});

test("a cancellation voids its picks and undo puts the game and every voided pick back", { skip }, async () => {
  const { admin } = createIsolatedClients(config);
  const token = testToken();
  let setup, playerId;
  try {
    setup = await regularWeek(admin, token, [at(2 * HOUR)]);
    const { period, games: [game] } = setup;
    playerId = await newPlayer(admin, `Undo ${token}`);
    assert.equal((await save(admin, playerId, period.id, [{ game_id: game.id, selected_team_id: game.away }])).error, null);
    assert.equal((await admin.rpc("record_game_disruption", { target_game_id: game.id, disruption_status: "cancelled" })).data[0].ats_voided, 1);
    assert.deepEqual(await results(admin, playerId, period.id), { [game.id]: "void" });
    const undone = await admin.rpc("undo_game_disruption", { target_game_id: game.id });
    assert.equal(undone.error, null, undone.error?.message);
    assert.deepEqual(undone.data[0], { ats_restored: 1, survivor_restored: 0 });
    assert.deepEqual(await results(admin, playerId, period.id), { [game.id]: "pending" });
    const { data: row } = await admin.from("games").select("status").eq("id", game.id).single();
    assert.equal(row.status, "scheduled");
    assert.match((await admin.rpc("undo_game_disruption", { target_game_id: game.id })).error?.message ?? "", /no disruption to undo/);
  } finally {
    if (setup) await admin.from("seasons").delete().eq("id", setup.seasonId);
    if (playerId) await admin.from("players").delete().eq("id", playerId);
    if (setup) await admin.from("teams").delete().in("id", setup.teamIds);
  }
});

test("a week hands off past a game still postponed: its picks are voided, never losses, and the week does not wait", { skip }, async () => {
  const { admin } = createIsolatedClients(config);
  const token = testToken();
  let setup, playerId;
  try {
    setup = await regularWeek(admin, token, [at(2 * HOUR)]);
    const { period, games: [game] } = setup;
    playerId = await newPlayer(admin, `Handoff ${token}`);
    assert.equal((await save(admin, playerId, period.id, [{ game_id: game.id, selected_team_id: game.away }])).error, null);
    assert.equal((await admin.rpc("record_game_disruption", { target_game_id: game.id, disruption_status: "postponed" })).error, null);
    const handoff = await admin.rpc("complete_scoring_period_atomically", { target_scoring_period_id: period.id, next_scoring_period_id: null, rollover_at: new Date().toISOString() });
    assert.equal(handoff.error, null, handoff.error?.message);
    assert.deepEqual(await results(admin, playerId, period.id), { [game.id]: "void" });
    const { data: completed } = await admin.from("scoring_periods").select("status").eq("id", period.id).single();
    assert.equal(completed.status, "complete");
    const { data: audit } = await admin.from("audit_logs").select("details").eq("action", "ats_pick_voided").eq("details->>game_id", game.id);
    assert.ok(audit.some((row) => row.details.reason === "postponed_at_handoff"));
  } finally {
    if (setup) await admin.from("seasons").delete().eq("id", setup.seasonId);
    if (playerId) await admin.from("players").delete().eq("id", playerId);
    if (setup) await admin.from("teams").delete().in("id", setup.teamIds);
  }
});

test("a postponed game rescheduled into a later week moves there: its old week's picks void, and undo moves it back with them pending", { skip }, async () => {
  const { admin } = createIsolatedClients(config);
  const token = testToken();
  let setup, playerId;
  try {
    setup = await regularWeek(admin, token, [at(-30 * 60 * 1000)]);
    const { period, games: [game], seasonId } = setup;
    playerId = await newPlayer(admin, `Mover ${token}`);
    // The pick went in before kickoff; the game kicked off and was postponed.
    assert.equal((await admin.from("games").update({ kickoff_at: at(2 * HOUR), line_lock_at: at(2 * HOUR) }).eq("id", game.id)).error, null);
    assert.equal((await save(admin, playerId, period.id, [{ game_id: game.id, selected_team_id: game.away }])).error, null);
    assert.equal((await admin.from("games").update({ kickoff_at: at(-30 * 60 * 1000), line_lock_at: at(-30 * 60 * 1000) }).eq("id", game.id)).error, null);
    assert.equal((await admin.rpc("record_game_disruption", { target_game_id: game.id, disruption_status: "postponed" })).error, null);

    // The next pool week, with a game of its own.
    const nextWeekKickoff = at(7 * 24 * HOUR);
    const { data: later, error: laterError } = await admin.from("scoring_periods")
      .insert({ season_id: seasonId, display_name: "Week 10", period_type: "regular", max_picks: 2, status: "upcoming", display_order: 10 }).select("id").single();
    assert.equal(laterError, null, laterError?.message);
    const { error: otherError } = await admin.from("games").insert({ external_game_id: `${token}-next`, scoring_period_id: later.id, away_team_id: game.home, home_team_id: game.away, kickoff_at: nextWeekKickoff, line_lock_at: nextWeekKickoff });
    assert.equal(otherError, null, otherError?.message);

    const movedKickoff = new Date(Date.parse(nextWeekKickoff) + 60 * 1000).toISOString();
    const moved = await admin.rpc("move_postponed_game_to_week", { target_game_id: game.id, new_kickoff_at: movedKickoff, new_line_lock_at: nextWeekKickoff });
    assert.equal(moved.error, null, moved.error?.message);
    assert.deepEqual({ from: moved.data[0].from_period_id, to: moved.data[0].to_period_id, voided: moved.data[0].ats_voided }, { from: period.id, to: later.id, voided: 1 });
    const { data: row } = await admin.from("games").select("scoring_period_id, status").eq("id", game.id).single();
    assert.deepEqual(row, { scoring_period_id: later.id, status: "scheduled" });
    assert.deepEqual(await results(admin, playerId, period.id), { [game.id]: "void" });
    // Nobody else may move a game between weeks.
    assert.match((await admin.from("games").update({ scoring_period_id: period.id }).eq("id", game.id)).error?.message ?? "", /cannot be moved|permanently pinned/);

    const undone = await admin.rpc("undo_game_move", { target_game_id: game.id });
    assert.equal(undone.error, null, undone.error?.message);
    assert.deepEqual(undone.data[0], { ats_restored: 1, survivor_restored: 0 });
    const { data: back } = await admin.from("games").select("scoring_period_id, status").eq("id", game.id).single();
    assert.deepEqual(back, { scoring_period_id: period.id, status: "postponed" });
    assert.deepEqual(await results(admin, playerId, period.id), { [game.id]: "pending" });
  } finally {
    if (setup) await admin.from("seasons").delete().eq("id", setup.seasonId);
    if (playerId) await admin.from("players").delete().eq("id", playerId);
    if (setup) await admin.from("teams").delete().in("id", setup.teamIds);
  }
});
