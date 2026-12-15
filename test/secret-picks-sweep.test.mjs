import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { createFakeDatabase } from "./helpers/fake-pool-database.mjs";
import { buildPool } from "./helpers/pool-fixture.mjs";

// One sweep over every page a player's phone reads (owner, 2026-12-15, after a Bowl tiebreaker was found showing): nothing a player has
// chosen for a game that has not kicked off (a Pick'em pick, a Survivor pick, a Bowl pick, the Bowl tiebreaker) may reach anyone else, the
// Commissioner included. Each page is read twice, by another player, from the same pool except that one player's hidden choice is changed
// to something else. If the two answers differ in any way, the page gives that choice away. As a check that the sweep can see picks at
// all, changing a choice for a game that HAS kicked off must change what the others see.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = { from: (...a) => globalThis.sweepDb.client.from(...a), rpc: (...a) => globalThis.sweepDb.client.rpc(...a), auth: { admin: {} } };", shortCircuit: true };
    if (specifier === "@/lib/authenticate-active-player") return { url: "data:text/javascript,export const authenticateActivePlayer = async () => ({ ok: true, player: globalThis.sweepViewer });", shortCircuit: true };
    if (specifier === "next/server") return { url: new URL("./helpers/next-server-stub.mjs", import.meta.url).href, shortCircuit: true };
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??= "fixture-publishable-key";
const { NextRequest } = await import("next/server.js");

const HIDER = "p3";   // the player whose hidden choices must stay hidden
const VIEWERS = {
  player: { id: "p2", first_name: "Player 02", active: true, is_commissioner: false, show_survivor_standings: true, show_bowl_card: true, show_pool_chat: true, hide_pickem_eliminated_rows: false, hide_survivor_eliminated_rows: false },
  commissioner: { id: "p1", first_name: "Player 01", active: true, is_commissioner: true, show_survivor_standings: true, show_bowl_card: true, show_pool_chat: true, hide_pickem_eliminated_rows: false, hide_survivor_eliminated_rows: false },
};
let fresh = 0;

/** One page as the viewer sees it, at `now`, from a copy of `tables`. A fresh copy of the route each time, so no cached answer is reused. */
async function read(route, query, tables, viewer, now) {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now });
  try {
    // A table this pool has no rows in (automation logs, reminders) reads as empty.
    const copy = new Proxy(structuredClone(tables), { has: () => true, get: (all, name) => (all[name] ??= []) });
    globalThis.sweepDb = createFakeDatabase(copy, { rpc: { snapshot_playoff_day_eligibility: () => [{ snapshot_day: "2027-01-17" }] } });
    globalThis.sweepViewer = viewer;
    globalThis.routeAfterCallbacks = [];
    fresh += 1;
    const { GET } = await import(`../src/app/api/${route}/route.ts?sweep=${fresh}`);
    const response = await GET(new NextRequest(`http://localhost/api/${route}${query}`, { headers: { authorization: "Bearer fixture" } }));
    const result = { status: response.status, body: await response.text() };
    return result;
  } finally {
    mock.timers.reset();
  }
}

/** Where two JSON answers first differ, for the failure message. */
function firstDifference(a, b, path = "$") {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const found = firstDifference(a[key], b[key], `${path}.${key}`);
      if (found) return found;
    }
  }
  return `${path}: ${JSON.stringify(a)?.slice(0, 120)} vs ${JSON.stringify(b)?.slice(0, 120)}`;
}
const parsed = (text) => { try { return JSON.parse(text); } catch { return text; } };

/** Swaps a pick to the other team of its game. */
function otherTeam(tables, pick, gamesTable, teamColumn = "selected_team_id") {
  const game = tables[gamesTable].find((row) => row.id === pick.game_id);
  pick[teamColumn] = pick[teamColumn] === game.away_team_id ? game.home_team_id : game.away_team_id;
}

/** A Pick'em pool at `now`, with Survivor picks: every player has one for each finished week, and the hider one for this week's last game. */
function nflPool(now, scenario) {
  const { tables } = buildPool({ seasonYear: 2026, now, scenario });
  Object.assign(tables, { bowl_pool_seasons: [], bowl_pool_games: [], bowl_pool_teams: [], bowl_pool_entries: [], bowl_pool_picks: [], bowl_pool_game_lines: [], bowl_pool_game_results: [], bowl_pool_championships: [] });   // no Bowl Pool this season
  const current = tables.scoring_periods.find((period) => period.season_id === "season-2026" && period.status === "active");
  const gamesOf = (periodId) => tables.games.filter((game) => game.scoring_period_id === periodId).sort((a, b) => a.kickoff_at.localeCompare(b.kickoff_at));
  for (const period of tables.scoring_periods.filter((row) => row.season_id === "season-2026" && row.status === "complete" && row.period_type === "regular")) {
    tables.players.forEach((player, index) => {
      const game = gamesOf(period.id)[index % gamesOf(period.id).length];
      tables.survivor_picks.push({ id: `sp-${period.id}-${player.id}`, survivor_entry_id: `entry-${player.id}`, scoring_period_id: period.id, game_id: game.id, selected_team_id: game.home_team_id, submitted_at: new Date(now.getTime() - 9 * 24 * 3600e3).toISOString(), locked_at: game.kickoff_at, result: "win" });
    });
  }
  const later = gamesOf(current.id).filter((game) => Date.parse(game.kickoff_at) > now.getTime());
  if (current.period_type === "regular" && later.length) {
    const game = later.at(-1);
    tables.survivor_picks.push({ id: `sp-now-${HIDER}`, survivor_entry_id: `entry-${HIDER}`, scoring_period_id: current.id, game_id: game.id, selected_team_id: game.away_team_id, submitted_at: now.toISOString(), locked_at: null, result: "pending" });
  }
  return { tables, current };
}

/** The hider's Pick'em pick on a game of this week that has, or has not, kicked off. */
function hiderPick(tables, current, now, started) {
  const kicked = (gameId) => Date.parse(tables.games.find((game) => game.id === gameId).kickoff_at) <= now.getTime();
  return tables.picks.find((pick) => pick.player_id === HIDER && pick.scoring_period_id === current.id && kicked(pick.game_id) === started);
}

// The Commissioner's own pages that read picks: the Commissioner plays too, so they follow the same rule.
const ADMIN_ROUTES = [["admin/pool-stats", ""], ["admin/integrity-rehearsal", ""], ["admin/grading-dashboard", ""], ["admin/operations-map", ""], ["admin/game-exceptions", ""], ["admin/extra-picks", `?playerId=${HIDER}`]];
const NFL_ROUTES = (current) => [["home", ""], ["board", "?bootstrap=1"], ["board", `?scoringPeriodId=${current.id}`], ["board-totals", `?week=${current.id}`], ["survivor", ""], ["season-snapshot", ""], ["trophy-room", ""], ["pool-chat", ""], ["profile", ""], ["badge", ""]];

/** Reads every route as the viewer before and after `change`; returns the routes whose answer changed, with where. */
async function sweep(routes, tables, change, viewer, now) {
  const changed = [];
  const changedTables = structuredClone(tables);
  change(changedTables);
  for (const [route, query] of routes) {
    const before = await read(route, query, tables, viewer, now);
    const after = await read(route, query, changedTables, viewer, now);
    if (before.body !== after.body) changed.push(`${route}${query} (${before.status}): ${firstDifference(parsed(before.body), parsed(after.body))}`);
  }
  return changed;
}

for (const [label, scenario, nowText] of [["regular season", "early_regular", "2026-10-04T19:00:00Z"], ["late season (Season Snapshot open)", "late_regular", "2026-12-20T19:00:00Z"], ["playoffs", "playoff_round", "2027-01-17T19:00:00Z"]]) {
  test(`Pick'em and Survivor, ${label}: no page shows another player a pick on a game that has not kicked off`, async () => {
    const now = new Date(nowText);
    const { tables, current } = nflPool(now, scenario);
    const hidden = hiderPick(tables, current, now, false);
    const shown = hiderPick(tables, current, now, true);
    assert.ok(hidden && shown, "the hider has a pick on a game still to come and one on a game under way");
    for (const [who, viewer] of Object.entries(VIEWERS)) {
      const routes = viewer.is_commissioner ? [...NFL_ROUTES(current), ...ADMIN_ROUTES] : NFL_ROUTES(current);
      // The check that the sweep sees picks: a pick on a game under way is public, so changing it changes the Big Board.
      const visible = await sweep(routes, tables, (copy) => otherTeam(copy, copy.picks.find((pick) => pick.id === shown.id), "games"), viewer, now);
      assert.ok(visible.some((line) => line.startsWith("board")), `${who}: the Big Board shows a pick on a game under way (${visible.join("; ") || "nothing changed"})`);
      assert.deepEqual(await sweep(routes, tables, (copy) => otherTeam(copy, copy.picks.find((pick) => pick.id === hidden.id), "games"), viewer, now), [], `${who}: the hider's unstarted Pick'em pick leaks`);
      const pastSurvivor = tables.survivor_picks.filter((pick) => pick.survivor_entry_id === `entry-${HIDER}` && pick.result === "win").at(-1);
      if (pastSurvivor) {
        const seen = await sweep(routes, tables, (copy) => otherTeam(copy, copy.survivor_picks.find((pick) => pick.id === pastSurvivor.id), "games"), viewer, now);
        assert.ok(seen.some((line) => line.startsWith("survivor") || line.startsWith("home")), `${who}: a finished week's Survivor pick shows (${seen.join("; ") || "nothing changed"})`);
      }
      if (current.period_type === "regular" && tables.survivor_picks.some((pick) => pick.id === `sp-now-${HIDER}`)) {
        assert.deepEqual(await sweep(routes, tables, (copy) => otherTeam(copy, copy.survivor_picks.find((pick) => pick.id === `sp-now-${HIDER}`), "games"), viewer, now), [], `${who}: the hider's unstarted Survivor pick leaks`);
      }
    }
  });
}

/** A Bowl Pool under way: one bowl played, one still to come, and the title game (the tiebreaker) to come. */
function bowlPool(now) {
  const { tables } = buildPool({ seasonYear: 2026, now, scenario: "late_regular" });
  const team = (id) => ({ id, display_name: `Bowl Team ${id}`, short_name: `BT ${id}`, abbreviation: id.toUpperCase(), primary_color: null, secondary_color: null });
  const game = (id, kickoff, extra = {}) => ({ id, season_id: "bs-2026", provider_game_id: `espn:${id}`, bowl_name: `${id} Bowl`, kickoff_at: kickoff, line_lock_at: kickoff, order_index: 1, status: "scheduled", is_cfp: false, away_team_id: null, home_team_id: null, away_score: null, home_score: null, time_confirmed: true, venue_name: null, venue_city: null, venue_state: null, espn_final_seen_at: null, espn_cancelled_seen_at: null, finalized_at: null, odds_event_id: null, created_at: "2026-12-01T00:00:00Z", ...extra });
  const games = [
    game("played", "2026-12-16T22:30:00Z", { status: "final", away_team_id: "b1", home_team_id: "b2", away_score: 31, home_score: 24 }),
    game("coming", "2026-12-22T01:00:00Z", { away_team_id: "b3", home_team_id: "b4" }),
    game("title", "2027-01-20T00:30:00Z", { away_team_id: "b5", home_team_id: "b6", is_cfp: true }),
  ];
  const entries = tables.players.slice(0, 6).map((player, index) => ({ id: `be-${player.id}`, season_id: "bs-2026", player_id: player.id, status: "active", championship_total_guess: 40 + index * 3, championship_total_submitted_at: "2026-12-10T00:00:00Z", preview_selections: [], opted_in_at: "2026-12-08T00:00:00Z", opted_out_at: null, created_at: "2026-12-08T00:00:00Z" }));
  entries.find((entry) => entry.player_id === HIDER).championship_total_guess = 61;
  const picks = entries.flatMap((entry, index) => games.filter((row) => row.id !== "title" || index % 2).map((row) => ({ id: `bp-${row.id}-${entry.player_id}`, entry_id: entry.id, game_id: row.id, selected_team_id: index % 2 ? row.away_team_id : row.home_team_id, submitted_at: "2026-12-12T00:00:00Z", graded_at: row.status === "final" ? "2026-12-17T03:00:00Z" : null, result: row.status === "final" ? (index % 2 ? "win" : "loss") : "pending" })));
  Object.assign(tables, {
    bowl_pool_seasons: [{ id: "bs-2026", season_year: 2026, status: "live", player_visible_at: "2026-12-07T08:00:00Z", first_kickoff_at: "2026-12-16T22:30:00Z", championship_game_id: "title", completed_at: null, last_sync_dispatched_at: null, created_at: "2026-12-01T00:00:00Z" }],
    bowl_pool_games: games, bowl_pool_teams: ["b1", "b2", "b3", "b4", "b5", "b6"].map(team), bowl_pool_entries: entries, bowl_pool_picks: picks,
    bowl_pool_game_lines: games.map((row) => ({ game_id: row.id, favorite_team_id: row.away_team_id, source_spread: 3, locked_spread: 3.5, source: "fixture", source_captured_at: "2026-12-10T00:00:00Z", locked_at: row.status === "final" ? row.kickoff_at : null, manual_override: false })),
    bowl_pool_game_results: [], bowl_pool_championships: [],
  });
  return tables;
}

test("Bowl Pool: no page shows another player a bowl pick or a tiebreaker before its game kicks off", async () => {
  const now = new Date("2026-12-20T19:00:00Z");
  const tables = bowlPool(now);
  const pickOf = (copy, gameId) => copy.bowl_pool_picks.find((pick) => pick.id === `bp-${gameId}-${HIDER}`);
  for (const [who, viewer] of Object.entries(VIEWERS)) {
    const routes = [["bowl-pool", ""], ["home", ""], ["board", "?bootstrap=1"], ["trophy-room", ""], ["profile", ""], ["badge", ""], ...(viewer.is_commissioner ? [["admin/bowl-pool-readiness", ""]] : [])];
    const visible = await sweep(routes, tables, (copy) => otherTeam(copy, pickOf(copy, "played"), "bowl_pool_games"), viewer, now);
    assert.ok(visible.some((line) => line.startsWith("bowl-pool")), `${who}: the Bowl Pool shows a pick on a bowl already played (${visible.join("; ") || "nothing changed"})`);
    assert.deepEqual(await sweep(routes, tables, (copy) => otherTeam(copy, pickOf(copy, "coming"), "bowl_pool_games"), viewer, now), [], `${who}: the hider's pick on a bowl still to come leaks`);
    assert.deepEqual(await sweep(routes, tables, (copy) => { copy.bowl_pool_entries.find((entry) => entry.player_id === HIDER).championship_total_guess = 73; }, viewer, now), [], `${who}: the hider's tiebreaker leaks`);
    assert.deepEqual(await sweep(routes, tables, (copy) => { copy.bowl_pool_entries.find((entry) => entry.player_id === HIDER).preview_selections = [{ game_id: "title", selected_team_id: "b6" }]; }, viewer, now), [], `${who}: the hider's unsaved Bowl choices leak`);
  }
});
