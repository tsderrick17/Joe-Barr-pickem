import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The featured-game reveal's send check and its saved receipt, run with the database scripted: both count a game as featured by the email plan's own
// rule (international, off-Sunday, or a Sunday kickoff before noon or from 8 PM Eastern), so a plain Sunday 1 PM game never triggers it and a
// Black Friday afternoon game does.
const NOW = new Date("2026-11-29T23:30:00Z");   // Sunday 6:30 PM Eastern
const GAMES = {
  sundayAfternoon: { id: "sun-1pm", kickoff_at: "2026-11-29T18:00:00Z", is_international: false, status: "live", away_team_id: "a", home_team_id: "b" },
  sundayLondon: { id: "sun-london", kickoff_at: "2026-11-29T18:00:00Z", is_international: true, status: "live", away_team_id: "c", home_team_id: "d" },
  blackFriday: { id: "black-friday", kickoff_at: "2026-11-27T20:00:00Z", is_international: false, status: "final", away_team_id: "e", home_team_id: "f" },
};
let games = [];
const respond = (table, calls) => {
  const single = calls.some(([name]) => name === "maybeSingle");
  if (table === "scoring_periods") return single ? { data: { id: "wk13", season_id: "s", display_name: "Week 13" }, error: null } : { data: [{ id: "wk13" }], error: null };
  if (table === "games") return { data: games, error: null };
  if (table === "picks") return { count: 2, data: games.map((game) => ({ player_id: "p1", game_id: game.id, selected_team_id: game.home_team_id, result: "pending", scoring_period_id: "wk13" })), error: null };
  if (table === "players") return { data: [{ id: "p1", first_name: "Al" }], error: null };
  if (table === "teams") return { data: [{ id: "b", abbreviation: "SUN" }, { id: "d", abbreviation: "LON" }, { id: "f", abbreviation: "BFR" }], error: null };
  if (table === "push_reminders") return { data: { source_game_ids: [] }, error: null };
  return { data: [], error: null };
};
globalThis.featuredFixture = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.featuredFixture.database[name](...args) });", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { reminderReadiness } = await import("../src/lib/reminder-readiness.ts");
const { ensureFeaturedWindowRevealSnapshot } = await import("../src/lib/reveal-snapshots.ts");

const withGames = async (list, work) => {
  games = list;
  globalThis.featuredFixture.database = recordingDatabase(respond);
  mock.timers.enable({ apis: ["Date"], now: NOW });
  try { return await work(); } finally { mock.timers.reset(); }
};

test("the send check waits on a plain Sunday 1 PM game, and goes for an off-Sunday or international one", async () => {
  const ready = (list, ids) => withGames(list, () => reminderReadiness("featured_window_reveal", ids.map((game) => game.id)));
  const plain = await ready([GAMES.sundayAfternoon], [GAMES.sundayAfternoon]);
  assert.deepEqual({ ready: plain.ready, reason: plain.reason }, { ready: false, reason: "The selected primetime or international game has not reached kickoff yet." });
  assert.equal((await ready([GAMES.blackFriday], [GAMES.blackFriday])).ready, true, "Black Friday afternoon");
  assert.equal((await ready([GAMES.sundayLondon], [GAMES.sundayLondon])).ready, true, "a Sunday international game");
});

test("the saved reveal uses the same rule: a plain Sunday 1 PM game alone is no featured reveal", async () => {
  await assert.rejects(withGames([GAMES.sundayAfternoon], () => ensureFeaturedWindowRevealSnapshot("r1", null, { persist: false })), { message: "No featured game has reached kickoff yet." });
  for (const [game, team] of [[GAMES.blackFriday, "BFR"], [GAMES.sundayLondon, "LON"]]) {
    const snapshot = JSON.stringify(await withGames([GAMES.sundayAfternoon, game], () => ensureFeaturedWindowRevealSnapshot("r1", null, { persist: false })));
    assert.ok(snapshot.includes(team), `${game.id}'s pick is revealed`);
    assert.equal(snapshot.includes("SUN"), false, "the plain Sunday game's pick stays private");
  }
});
