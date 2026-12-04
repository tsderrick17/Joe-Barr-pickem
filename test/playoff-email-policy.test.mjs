import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The playoff-day recap and its email copy run for real in playoff-recap-behavior.test.mjs; the three plans' playoff toggles in email-plans.visual.spec.ts; the
// email images (full-width receipts table, the Survivor count under the Survivor table) in the email artwork render and baseline tests.
// Here the two reveal receipts are built by the real code against a scripted database: each shows only the games of the kickoff its
// email was scheduled for, even when it goes out after a later game has started.
const fixture = globalThis.revealFixture = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.revealFixture.database[name](...args) });", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { ensurePlayoffPublicRevealSnapshot, ensureFeaturedWindowRevealSnapshot } = await import("../src/lib/reveal-snapshots.ts");

const TEAMS = ["t1", "t2", "t3", "t4", "t5", "t6"].map((id, index) => ({ id, abbreviation: `T${index + 1}`, mascot: `Mascot${index + 1}` }));
const PLAYERS = [{ id: "p1", first_name: "Ann" }, { id: "p2", first_name: "Bo" }];
const filterIn = (rows, calls) => calls.filter(([name]) => name === "in").reduce((kept, [, [column, values]]) => kept.filter((row) => !(column in row) || values.includes(row[column])), rows);
async function build({ now, period, periods, games, picks, sourceGameIds, lines = [] }, make) {
  fixture.database = recordingDatabase((table, calls) => {
    const single = calls.some(([name]) => name === "maybeSingle");
    if (table === "scoring_periods") return { data: single ? period : periods, error: null };
    if (table === "push_reminders") return { data: { source_game_ids: sourceGameIds }, error: null };
    if (table === "players") return { data: PLAYERS, error: null };
    if (table === "games") return { data: games, error: null };
    if (table === "picks") return { data: picks, error: null };
    if (table === "teams") return { data: filterIn(TEAMS, calls), error: null };
    if (table === "game_lines") return { data: filterIn(lines, calls), error: null };
    if (table === "survivor_picks") return { data: [], error: null };
    throw new Error(`unexpected table ${table}`);
  });
  mock.timers.enable({ apis: ["Date"], now: new Date(now) });
  try { return await make(); } finally { mock.timers.reset(); }
}

// A divisional Saturday: the 4:30 PM game and the 8:15 PM game have both kicked off by 9 PM.
const ROUND = { id: "div", season_id: "s", display_name: "Divisional Round", display_order: 20, period_type: "playoff", status: "active", max_picks: 4 };
const PLAYOFF = {
  now: "2027-01-17T02:00:00Z",
  period: ROUND,
  periods: [ROUND],
  games: [
    { id: "early", scoring_period_id: "div", away_team_id: "t1", home_team_id: "t2", kickoff_at: "2027-01-16T21:30:00Z", status: "in_progress" },
    { id: "late", scoring_period_id: "div", away_team_id: "t3", home_team_id: "t4", kickoff_at: "2027-01-17T01:15:00Z", status: "in_progress" },
    { id: "sunday", scoring_period_id: "div", away_team_id: "t5", home_team_id: "t6", kickoff_at: "2027-01-17T18:00:00Z", status: "scheduled" },
  ],
  picks: [
    { player_id: "p1", game_id: "early", selected_team_id: "t1", result: null, scoring_period_id: "div" },
    { player_id: "p1", game_id: "late", selected_team_id: "t3", result: null, scoring_period_id: "div" },
    { player_id: "p2", game_id: "late", selected_team_id: "t4", result: null, scoring_period_id: "div" },
  ],
  lines: [{ game_id: "early", favorite_team_id: "t1", locked_spread: 3.5 }],
};

test("a playoff reveal shows only the kickoff it was scheduled for, even sent after a later game started", async () => {
  const snapshot = await build({ ...PLAYOFF, sourceGameIds: ["early"] }, () => ensurePlayoffPublicRevealSnapshot("r1", null, { persist: false }));
  assert.equal(snapshot.matchup, "Mascot1 vs. Mascot2");
  assert.deepEqual(snapshot.rows.map((row) => [row.name, row.picks]), [["Ann", ["T1 −3.5"]], ["Bo", ["NO PICK — LOSS"]]], "a player with no pick on the game shows it as a loss");
});

test("a playoff reveal with no scheduled games shows the latest kickoff, every player once per game", async () => {
  const snapshot = await build({ ...PLAYOFF, sourceGameIds: [] }, () => ensurePlayoffPublicRevealSnapshot("r1", null, { persist: false }));
  assert.equal(snapshot.matchup, "Mascot3 vs. Mascot4");
  assert.deepEqual(snapshot.rows.map((row) => [row.name, row.picks]), [["Ann", ["T3 · —"]], ["Bo", ["T4 · —"]]]);
});

// A regular week: the Thursday night game, then the London game Sunday morning, then the 1 PM games (not featured).
const WEEK = { id: "w5", season_id: "s", display_name: "Week 5" };
const FEATURED = {
  now: "2026-10-11T18:00:00Z",
  period: WEEK,
  periods: [WEEK],
  games: [
    { id: "thursday", away_team_id: "t1", home_team_id: "t2", kickoff_at: "2026-10-09T00:15:00Z", is_international: false, status: "final" },
    { id: "london", away_team_id: "t3", home_team_id: "t4", kickoff_at: "2026-10-11T13:30:00Z", is_international: true, status: "in_progress" },
    { id: "one-pm", away_team_id: "t5", home_team_id: "t6", kickoff_at: "2026-10-11T17:00:00Z", is_international: false, status: "in_progress" },
  ],
  picks: [
    { player_id: "p1", game_id: "thursday", selected_team_id: "t1", result: "win", scoring_period_id: "w5" },
    { player_id: "p1", game_id: "london", selected_team_id: "t3", result: null, scoring_period_id: "w5" },
    { player_id: "p1", game_id: "one-pm", selected_team_id: "t5", result: null, scoring_period_id: "w5" },
    { player_id: "p2", game_id: "thursday", selected_team_id: "t2", result: "loss", scoring_period_id: "w5" },
  ],
};

test("a featured-game reveal shows only the picks on its own scheduled game", async () => {
  const snapshot = await build({ ...FEATURED, sourceGameIds: ["london"] }, () => ensureFeaturedWindowRevealSnapshot("r2", null, { persist: false }));
  assert.deepEqual(snapshot.rows.map((row) => [row.name, row.picks]), [["Ann", ["T3 · —"]]], "not Thursday's picks, not the 1 PM pick, and no row for a player with nothing on this game");
});

test("a featured-game reveal with no scheduled games covers every featured game so far, never a Sunday afternoon game", async () => {
  const snapshot = await build({ ...FEATURED, sourceGameIds: [] }, () => ensureFeaturedWindowRevealSnapshot("r2", null, { persist: false }));
  assert.deepEqual(snapshot.rows.map((row) => [row.name, [...row.picks].sort()]), [["Ann", ["T1 · —", "T3 · —"]], ["Bo", ["T2 · —"]]]);
});
