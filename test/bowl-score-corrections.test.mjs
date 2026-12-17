import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";
import { bowlCorrectionChanges, composeBowlCorrectionAlert, gradeBowlPick } from "../src/lib/bowl-score-correction-rules.js";
import { changesLine } from "../src/lib/score-corrections.js";

// Competition parity audit (2026-12-17): a bowl final ESPN changes after the pool graded it gets the NFL's treatment. The worker's look runs here
// with the database, ESPN, CollegeFootballData and the Commissioner's note scripted.

test("a Bowl pick is graded here exactly as grade_bowl_pool_final_picks grades it", () => {
  const game = { awayTeamId: "a", homeTeamId: "h", favoriteTeamId: "h", lockedSpread: 3.5 };
  assert.equal(gradeBowlPick({ ...game, selectedTeamId: "h", awayScore: 20, homeScore: 24 }), "win", "favorite covers 3.5 by winning by 4");
  assert.equal(gradeBowlPick({ ...game, selectedTeamId: "h", awayScore: 21, homeScore: 24 }), "loss");
  assert.equal(gradeBowlPick({ ...game, selectedTeamId: "a", awayScore: 21, homeScore: 24 }), "win", "underdog +3.5 loses by 3");
  assert.equal(gradeBowlPick({ ...game, lockedSpread: 0, favoriteTeamId: null, selectedTeamId: "a", awayScore: 17, homeScore: 17 }), "loss", "a pick'em tie is a loss");
  assert.equal(gradeBowlPick({ ...game, lockedSpread: 0, favoriteTeamId: null, selectedTeamId: "a", awayScore: 18, homeScore: 17 }), "win");
  assert.equal(gradeBowlPick({ ...game, favoriteTeamId: null, selectedTeamId: "a", awayScore: 18, homeScore: 17 }), "pending", "a spread with no favorite is not graded");
  assert.equal(gradeBowlPick({ ...game, lockedSpread: null, selectedTeamId: "a", awayScore: 18, homeScore: 17 }), "pending");
  // The SQL it mirrors: a pick'em goes to the straight-up winner, otherwise margin with the spread must be above zero.
  const sql = readFileSync(new URL("../supabase/migrations/20260929010000_atomic_grading_and_line_lock.sql", import.meta.url), "utf8");
  assert.match(sql, /when locked_spread = 0 then[\s\S]*?> 0 then 'win' else 'loss' end[\s\S]*?when favorite_team_id is null then null[\s\S]*?then -locked_spread[\s\S]*?else locked_spread end[\s\S]*?\) > 0 then 'win'/);
});

test("a corrected bowl final lists every graded pick whose result flips, and the alert sends the Commissioner to the Bowl Pool page", () => {
  const changes = bowlCorrectionChanges({ awayTeamId: "a", homeTeamId: "h", favoriteTeamId: "h", lockedSpread: 3.5, awayScore: 21, homeScore: 24, picks: [
    { player: "Zac", selectedTeamId: "h", result: "win" }, { player: "Al", selectedTeamId: "a", result: "loss" }, { player: "Ron", selectedTeamId: "a", result: "win" }, { player: "Gary", selectedTeamId: "h", result: "pending" },
  ] });
  assert.deepEqual(changes, [{ player: "Al", pool: "Bowl Pool", from: "loss", to: "win" }, { player: "Zac", pool: "Bowl Pool", from: "win", to: "loss" }]);
  const alert = composeBowlCorrectionAlert([{ matchup: "Toledo at GA Southern", week: "Cure Bowl", saved: "20–24", espn: "21–24", changes }], changesLine);
  assert.equal(alert.verdict, "ESPN changed the final of the Cure Bowl");
  assert.deepEqual(alert.lines, ["Cure Bowl (Toledo at GA Southern): saved 20–24, ESPN now 21–24.", "It changes 2 picks: Al (Bowl Pool) loss → win, Zac (Bowl Pool) win → loss.", "Nothing changes until you choose: Apply or Keep as is, on the Bowl Pool page."]);
  assert.equal(alert.pushBody, "Cure Bowl 20–24 → 21–24. Apply or keep it on the Bowl Pool page.");
});

// The worker's look.
const NOW = new Date("2026-12-23T18:00:00Z");
const espnFinal = (id, away, home) => ({ id, date: "2026-12-22T22:00Z", status: { type: { name: "STATUS_FINAL", completed: true } }, competitions: [{ status: { type: { name: "STATUS_FINAL", completed: true } }, competitors: [{ homeAway: "away", score: String(away) }, { homeAway: "home", score: String(home) }] }] });
let fixture;
const respond = (table, calls) => {
  const name = (wanted) => calls.some(([call]) => call === wanted);
  if (table === "bowl_pool_games") return { data: fixture.finals, error: null };
  if (table === "bowl_score_correction_reviews" && name("update")) { fixture.marked.push(calls); return { data: null, error: null }; }
  if (table === "bowl_score_correction_reviews") return { data: fixture.open, error: null };
  if (table === "rpc:note_bowl_score_correction_seen") { fixture.seen.push(calls); return { data: [fixture.seenAnswer], error: null }; }
  throw new Error(`unexpected ${table}`);
};
globalThis.bowlCorrectionFixture = {};
registerHooks({
  resolve(specifier, context, nextResolve) {
    const stub = (body) => ({ url: `data:text/javascript,${encodeURIComponent(body)}`, shortCircuit: true });
    const fx = "globalThis.bowlCorrectionFixture";
    if (specifier === "@/lib/supabase-admin") return stub(`export const supabaseAdmin = { from: (...a) => ${fx}.database.from(...a), rpc: (name, args) => ${fx}.database.from("rpc:" + name).select(args) };`);
    if (specifier === "@/lib/bowl-sync-sources") return stub(`export const espnPostseasonEvents = async () => ${fx}.espn;`);
    if (specifier === "@/lib/bowl-score-backup") return stub(`export const backupPostseasonGames = async () => ${fx}.backup;`);
    if (specifier === "@/lib/bowl-score-backup-match.js") return stub(`export const backupVerdict = () => ({ state: ${fx}.verdict });`);
    if (specifier === "@/lib/watchdog-notify") return stub(`export const noteCommissioners = async (note) => { ${fx}.notes.push(note); };`);
    if (specifier === "@/lib/operational-warnings") return stub(`export const noteOperationalWarning = async (...a) => { ${fx}.warnings.push(a); };`);
    if (specifier === "@/lib/bowl-score-correction-autopilot") return nextResolve("../src/lib/bowl-score-correction-autopilot.ts", context);
    return nextResolve(specifier, context);
  },
});
const autopilot = await import("../src/lib/bowl-score-correction-autopilot.ts");
const start = (over = {}) => {
  fixture = { finals: [{ id: "g1", bowl_name: "Cure", provider_game_id: "espn:401", away_score: 20, home_score: 24 }], open: [], seen: [], marked: [], seenAnswer: { review_id: "r1", confirmed: false, needs_notice: false }, ...over };
  Object.assign(bowlCorrectionFixture, { database: recordingDatabase(respond), espn: [espnFinal("401", 20, 24)], backup: null, verdict: "off", notes: [], warnings: [], ...over.globals });
};

test("ESPN agreeing with the saved final writes nothing", async () => {
  start();
  assert.deepEqual(await autopilot.checkBowlScoreCorrections(NOW), { compared: 1, open: 0, notified: 0 });
  assert.equal(fixture.seen.length, 0);
});

test("a changed final is recorded as a review, and the Commissioner is not told until ESPN has said it twice", async () => {
  start({ globals: { espn: [espnFinal("401", 21, 24)] } });
  assert.deepEqual(await autopilot.checkBowlScoreCorrections(NOW), { compared: 1, open: 0, notified: 0 });
  assert.equal(fixture.seen.length, 1);
  assert.deepEqual(fixture.seen[0].find(([call]) => call === "select")[1][0], { target_game_id: "g1", provider_away: 21, provider_home: 24, seen_at: NOW.toISOString() });
  assert.equal(bowlCorrectionFixture.notes.length, 0);
});

test("a confirmed change the second source disagrees with waits, and says why", async () => {
  start({ seenAnswer: { review_id: "r1", confirmed: true, needs_notice: true }, globals: { espn: [espnFinal("401", 21, 24)], verdict: "disagree" } });
  assert.equal((await autopilot.checkBowlScoreCorrections(NOW)).notified, 0);
  assert.equal(fixture.marked.length, 0, "not marked as told, so the next run asks again");
  assert.match(bowlCorrectionFixture.warnings[0][1], /CollegeFootballData does not agree/);
});

test("a confirmed change is marked before the Commissioner is told, once", async () => {
  start({ seenAnswer: { review_id: "r1", confirmed: true, needs_notice: true }, globals: { espn: [espnFinal("401", 21, 24)], verdict: "agree" } });
  const result = await autopilot.checkBowlScoreCorrections(NOW);
  assert.equal(result.notified, 1);
  assert.equal(fixture.marked.length, 1);
  assert.ok(fixture.marked[0].some(([call, args]) => call === "is" && args[0] === "notified_at"), "only a review not told yet is marked");
});

test("no final in the last three days: ESPN is not even read", async () => {
  start({ finals: [], globals: { espn: null } });
  assert.deepEqual(await autopilot.checkBowlScoreCorrections(NOW), { compared: 0, open: 0, notified: 0 });
});

test("the Bowl worker runs the look after the scores and never lets it stop the run; the Bowl Pool page shows the card", () => {
  const worker = readFileSync(new URL("../src/lib/sync-bowl-pool.ts", import.meta.url), "utf8");
  assert.match(worker, /checkpoint\("scores"\)[\s\S]*checkpoint\("score corrections"\);\s*const scoreCorrections = await checkBowlScoreCorrections\(now\)\.catch\(/);
  const page = readFileSync(new URL("../src/app/admin/bowl-pool/page.tsx", import.meta.url), "utf8");
  assert.match(page, /<ScoreCorrections endpoint="\/api\/admin\/bowl-pool\/score-corrections" pools="Bowl Pool" \/>/);
});
