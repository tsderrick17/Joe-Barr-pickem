import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The Bowl Pool page's data, run through the real route against a scripted database: a pick on a game that has not
// kicked off shows to everyone only as a marker that it is in, never which team (owner, 2026-12-17); the
// standings use the shared order (wins, then the championship tiebreaker); a side kept on a game whose teams are not known yet
// (made in the Commissioner's preview before 2026-12-16) stays apart from real team picks, and no new one can be made.
const NOW = "2026-12-20T12:00:00Z";
const SEASON = { id: "s1", season_year: 2026, player_visible_at: "2026-12-07T08:00:00Z", first_kickoff_at: "2026-12-19T18:00:00Z", championship_game_id: "g1" };
const game = (id, kickoff_at, extra) => ({ id, provider_game_id: `espn:${id}`, bowl_name: `${id} Bowl`, kickoff_at, line_lock_at: kickoff_at, order_index: 1, status: "scheduled", is_cfp: false, away_team_id: null, home_team_id: null, away_score: null, home_score: null, venue_city: null, venue_state: null, time_confirmed: true, ...extra });
const GAMES = [
  game("g1", "2026-12-19T18:00:00Z", { status: "final", away_team_id: "t1", home_team_id: "t2", away_score: 30, home_score: 24 }),   // played: 54 points
  game("g2", "2026-12-27T18:00:00Z", { away_team_id: "t3", home_team_id: "t4" }),   // still to come
  game("g3", "2026-12-31T18:00:00Z"),   // still to come, teams not known yet
];
const TEAMS = ["t1", "t2", "t3", "t4"].map((id) => ({ id, display_name: `Team ${id}`, short_name: id, abbreviation: id, primary_color: null, secondary_color: null }));
// Listed out of order, so a page that forgot to sort would show Cy first.
const ENTRIES = [
  { id: "e3", player_id: "p3", status: "active", championship_total_guess: 54 },
  { id: "e1", player_id: "p1", status: "active", championship_total_guess: 60 },
  { id: "e2", player_id: "p2", status: "active", championship_total_guess: 52 },
];
const PICKS = [
  { entry_id: "e1", game_id: "g1", selected_team_id: "t1", result: "win" },
  { entry_id: "e2", game_id: "g1", selected_team_id: "t1", result: "win" },
  { entry_id: "e3", game_id: "g1", selected_team_id: "t2", result: "loss" },
  { entry_id: "e1", game_id: "g2", selected_team_id: "t3", result: null },
  { entry_id: "e2", game_id: "g2", selected_team_id: "t4", result: null },
];
const PLAYERS = [{ id: "p1", first_name: "Ann" }, { id: "p2", first_name: "Bo" }, { id: "p3", first_name: "Cy" }, { id: "c1", first_name: "Commish" }];

const fixture = globalThis.bowlPicksFixture = { database: null, player: null };
let ownEntry = null;
const respond = (table, calls) => {
  const single = calls.some(([name]) => name === "maybeSingle");
  const eq = (column) => calls.find(([name, args]) => name === "eq" && args[0] === column)?.[1][1];
  const rows = {
    bowl_pool_seasons: SEASON,
    bowl_pool_games: GAMES,
    bowl_pool_teams: TEAMS,
    bowl_pool_entries: single ? ownEntry : ENTRIES,
    bowl_pool_picks: eq("entry_id") ? PICKS.filter((pick) => pick.entry_id === eq("entry_id")) : PICKS,
    bowl_pool_game_lines: [], bowl_pool_game_results: [], players: PLAYERS, pool_championships: [], bowl_pool_championships: [],
  }[table];
  if (rows === undefined) throw new Error(`unexpected table ${table}`);
  return { data: rows, error: null };
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/supabase-admin") return shim("export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.bowlPicksFixture.database[name](...args) });");
    if (specifier === "@/lib/authenticate-active-player") return shim("export const authenticateActivePlayer = async () => ({ ok: true, player: globalThis.bowlPicksFixture.player });");
    if (specifier === "@/lib/off-season-gate") return shim("export const refuseWhenSeasonClosed = async () => null;");
    if (specifier === "next/server") return { url: new URL("./helpers/next-server-stub.mjs", import.meta.url).href, shortCircuit: true };
    if (specifier === "server-only") return shim("export {};");
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { GET, POST } = await import("../src/app/api/bowl-pool/route.ts");

const ANN = { id: "p1", first_name: "Ann", is_commissioner: false };
const COMMISSIONER = { id: "c1", first_name: "Commish", is_commissioner: true };
async function as(player, entry, call, now = NOW) {
  fixture.player = player;
  ownEntry = entry;
  fixture.database = recordingDatabase(respond, { rpc: (name) => (name === "save_bowl_pool_submission" ? { data: "e-saved", error: null } : { data: null, error: null }) });
  mock.timers.enable({ apis: ["Date"], now: new Date(now) });
  try {
    const response = await call();
    return { status: response.status, body: await response.json() };
  } finally { mock.timers.reset(); }
}
const page = (player, entry, now) => as(player, entry, () => GET(new Request("http://localhost/api/bowl-pool", { headers: { authorization: "Bearer fixture" } })), now);
const submit = (player, selections, entry = null, now) => as(player, entry, () => POST(new Request("http://localhost/api/bowl-pool", { method: "POST", headers: { authorization: "Bearer fixture" }, body: JSON.stringify({ optedIn: true, selections, championshipTotalGuess: 50 }) })), now);
const markers = (body) => body.privatePickMarkers.map((marker) => `${marker.playerId}:${marker.game_id}`).sort();

test("a pick on a game still to come shows everyone it is in, and nobody sees which team", async () => {
  const { status, body } = await page(ANN, { id: "e1", status: "active", championship_total_guess: 60, opted_in_at: null, opted_out_at: null, preview_selections: [] });
  assert.equal(status, 200);
  assert.deepEqual(markers(body), ["p1:g2", "p2:g2"], "Ann sees her own marker and Bo's (owner, 2026-12-17)");
  assert.ok(body.privatePickMarkers.every((marker) => !("selected_team_id" in marker)), "a marker never says which team");
  assert.deepEqual(body.publicPicks.map((pick) => `${pick.playerId}:${pick.game_id}`).sort(), ["p1:g1", "p2:g1", "p3:g1"], "only games that have kicked off are public");
});

test("the Commissioner sees the same markers as any player, and no teams before kickoff", async () => {
  const { body } = await page(COMMISSIONER, null);
  assert.deepEqual(markers(body), ["p1:g2", "p2:g2"]);
  assert.ok(body.publicPicks.every((pick) => pick.game_id === "g1"));
});

test("an opted-out player's pick shows as in to nobody but them", async () => {
  const bo = ENTRIES.find((entry) => entry.id === "e2");
  bo.status = "opted_out";
  try {
    assert.deepEqual(markers((await page(ANN, null)).body), ["p1:g2"], "Ann no longer sees Bo's marker");
    assert.deepEqual(markers((await page({ id: "p2", first_name: "Bo", is_commissioner: false }, null)).body), ["p1:g2", "p2:g2"], "Bo still sees his own");
  } finally { bo.status = "active"; }
});

test("before the opening nobody sees the Bowl Pool or can save to it, the Commissioner included", async () => {
  const early = "2026-12-01T12:00:00Z";
  assert.equal((await page(COMMISSIONER, null, early)).status, 404);
  assert.equal((await submit(COMMISSIONER, [{ gameId: "g2", teamId: "t3" }], null, early)).status, 409);
  assert.equal(fixture.database.rpcCalls.length, 0, "nothing saved");
});

test("after the first kickoff the Commissioner cannot take a seat, like any player", async () => {
  const late = await submit(COMMISSIONER, [{ gameId: "g2", teamId: "t3" }], null);
  assert.equal(late.status, 409);
  assert.equal(fixture.database.rpcCalls.length, 0, "nothing saved");
});

test("the standings put most wins first, then the guess closest to the championship total", async () => {
  const { body } = await page(ANN, null);
  // Ann and Bo are both 1-0; the championship scored 54, Bo guessed 52 and Ann 60. Cy is 0-1 despite guessing 54.
  assert.deepEqual(body.standings.map((row) => `${row.playerName} ${row.wins}-${row.losses}`), ["Bo 1-0", "Ann 1-0", "Cy 0-1"]);
});

const KEPT = { id: "e-saved", status: "active", championship_total_guess: 50, opted_in_at: null, opted_out_at: null, preview_selections: [{ game_id: "g3", side: "favorite" }] };

test("a side already kept on a game with no teams yet comes back unchanged, apart from team picks", async () => {
  const saved = await submit(COMMISSIONER, [{ gameId: "g3", side: "favorite" }, { gameId: "g2", teamId: "t3" }], KEPT);
  assert.equal(saved.status, 200);
  const [rpc] = fixture.database.rpcCalls;
  assert.deepEqual(rpc.args.target_selections, [{ game_id: "g2", team_id: "t3" }], "only a real team is a gradeable pick");
  const update = fixture.database.queries.find((query) => query.table === "bowl_pool_entries" && query.calls.some(([name]) => name === "update"));
  assert.deepEqual(update.calls.find(([name]) => name === "update")[1][0], { preview_selections: [{ game_id: "g3", side: "favorite" }] });
  assert.ok(update.calls.some(([name, args]) => name === "eq" && args[0] === "id" && args[1] === "e-saved"), "on the entry just saved");

  const { body } = await page(COMMISSIONER, KEPT);
  assert.deepEqual(body.ownPreviewSelections, [{ game_id: "g3", side: "favorite" }]);
  assert.ok(markers(body).includes("c1:g3"), "the kept side shows as the Commissioner's own marker");
});

test("nobody can make a new side pick on a game with no teams, the Commissioner included", async () => {
  const player = await submit(ANN, [{ gameId: "g3", side: "favorite" }], { id: "e1", status: "active" });
  assert.equal(player.status, 400);
  assert.equal(fixture.database.rpcCalls.length, 0, "nothing saved");
  const commissioner = await submit(COMMISSIONER, [{ gameId: "g3", side: "underdog" }], KEPT);
  assert.equal(commissioner.status, 400, "a different side than the one kept is a new pick");
  const known = await submit(COMMISSIONER, [{ gameId: "g2", side: "favorite" }], KEPT);
  assert.equal(known.status, 400, "a game with its teams known takes a team, not a side");
  assert.equal(fixture.database.rpcCalls.length, 0);
});
