import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";
import { espnHeadline, headlineIsPoolGame } from "../src/lib/bowl-pool-espn-schedule.js";
import { backupGameFor, backupVerdict, schoolKey } from "../src/lib/bowl-score-backup-match.js";

// The Bowl Pool's second score source (owner, 2026-12-03): a final ESPN calls is saved once CollegeFootballData has the same game final with the
// same score for each side; a disagreement is never graded; a backup that never has the game final lets ESPN's score stand alone after 30 minutes.
const fixture = JSON.parse(await readFile(new URL("./fixtures/espn-bowls-2025.json", import.meta.url), "utf8"));
const poolEvents = fixture.events.filter((event) => headlineIsPoolGame(espnHeadline(event)));
const side = (event, homeAway) => event.competitions[0].competitors.find((competitor) => competitor.homeAway === homeAway);
/** CollegeFootballData's copy of an ESPN game, in its current field names: the same id, schools by name, the same points. */
const backupOf = (event, change = {}) => ({
  id: Number(event.id), startDate: event.date, completed: true,
  homeTeam: side(event, "home").team.location, homePoints: Number(side(event, "home").score),
  awayTeam: side(event, "away").team.location, awayPoints: Number(side(event, "away").score), ...change,
});

const withoutId = (game) => { const copy = { ...game }; delete copy.id; return copy; };

test("on last season's 46 bowls the backup agrees with ESPN on every game, in either spelling of its fields, found by id or by the two schools", () => {
  for (const event of poolEvents) {
    assert.equal(backupVerdict(event, [backupOf(event)]).state, "agree", event.name);
    assert.equal(backupVerdict(event, [withoutId(backupOf(event))]).state, "agree", `${event.name}, found by its schools`);
    const old = { id: Number(event.id), start_date: event.date, completed: true, home_team: side(event, "home").team.location, home_points: Number(side(event, "home").score), away_team: side(event, "away").team.location, away_points: Number(side(event, "away").score) };
    assert.equal(backupVerdict(event, [old]).state, "agree", `${event.name}, older field names`);
  }
});

test("a neutral-site bowl listed the other way round still agrees, each score matched to its school", () => {
  const event = poolEvents[0];
  const flipped = { startDate: event.date, completed: true, homeTeam: side(event, "away").team.location, homePoints: Number(side(event, "away").score), awayTeam: side(event, "home").team.location, awayPoints: Number(side(event, "home").score) };
  assert.equal(backupVerdict(event, [flipped]).state, "agree");
});

test("a different score is a disagreement; a game the backup lacks, has not finished, or could not read is pending; no backup set up is off", () => {
  const event = poolEvents[5];
  const away = Number(side(event, "away").score);
  const verdict = backupVerdict(event, [backupOf(event, { awayPoints: away + 7 })]);
  assert.deepEqual(verdict, { state: "disagree", backup: { away: away + 7, home: Number(side(event, "home").score) } });
  assert.equal(backupVerdict(event, [backupOf(event, { completed: false })]).state, "pending");
  assert.equal(backupVerdict(event, [backupOf(event, { homePoints: null })]).state, "pending");
  assert.equal(backupVerdict(event, [backupOf(poolEvents[6])]).state, "pending", "another game is not this one");
  assert.equal(backupVerdict(event, []).state, "pending");
  assert.equal(backupVerdict(event, "unavailable").state, "pending");
  assert.equal(backupVerdict(event, null).state, "off");
  // Found by its schools only on its own day: the same two schools a week apart are another game.
  assert.equal(backupGameFor(event, [withoutId(backupOf(event, { startDate: new Date(Date.parse(event.date) + 7 * 24 * 60 * 60 * 1000).toISOString() }))]), null);
  assert.equal(schoolKey("Hawaiʻi"), schoolKey("Hawaii"));
  assert.equal(schoolKey("San José State"), schoolKey("San Jose State"));
});

// The worker with a backup set up.
const NOW = new Date("2026-01-01T20:00:00Z");
const EVENT = poolEvents[10];
let game; let database;
globalThis.bowlBackupFixture = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.bowlBackupFixture.database[name](...args) });", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
delete process.env.BOWL_POOL_ODDS_API_ENABLED;
const { syncBowlPool, BACKUP_WAIT_MINUTES } = await import("../src/lib/sync-bowl-pool.ts");
const { resetOperationalWarningMemo } = await import("../src/lib/operational-warnings.ts");
const respond = (table, calls) => {
  const names = calls.map(([name]) => name);
  if (table === "bowl_pool_seasons") return { data: { id: "season-1", player_visible_at: "2025-12-07T08:00:00Z", first_kickoff_at: game.kickoff_at }, error: null };
  if (table === "bowl_pool_games") return names.includes("update") ? { data: null, error: null } : { data: [game], error: null };
  if (table === "bowl_pool_game_lines") return { data: [], error: null };
  throw new Error(`unexpected table ${table}`);
};

/** One worker run: ESPN answers with `espn`; the backup with `backup` (an array of games, or an HTTP status). */
async function run({ espn = EVENT, backup = [backupOf(EVENT)], seenMinutesAgo = null, key = "fixture-key" } = {}) {
  game = { id: "game-1", bowl_name: espnHeadline(EVENT), provider_game_id: `espn:${EVENT.id}`, odds_event_id: null, kickoff_at: EVENT.date, line_lock_at: EVENT.date, away_team_id: "a", home_team_id: "b", status: "live", order_index: 1, espn_cancelled_seen_at: null,
    espn_final_seen_at: seenMinutesAgo === null ? null : new Date(NOW.getTime() - seenMinutesAgo * 60 * 1000).toISOString() };
  resetOperationalWarningMemo();
  database = recordingDatabase(respond);
  globalThis.bowlBackupFixture.database = database;
  if (key) process.env.CFBD_API_KEY = key; else delete process.env.CFBD_API_KEY;
  const asked = [];
  const realFetch = globalThis.fetch; const realWarn = console.warn;
  globalThis.fetch = async (url, options) => {
    asked.push({ url: String(url), auth: options?.headers?.Authorization });
    if (String(url).startsWith("https://site.api.espn.com/")) return { ok: true, json: async () => ({ events: [{ ...espn, season: undefined }] }) };
    if (String(url).startsWith("https://api.collegefootballdata.com/")) return typeof backup === "number" ? { ok: false, status: backup, json: async () => ({}) } : { ok: true, status: 200, json: async () => backup };
    throw new Error(`unexpected request ${url}`);
  };
  console.warn = () => {};
  try { return { result: await syncBowlPool(NOW), asked }; } finally { globalThis.fetch = realFetch; console.warn = realWarn; delete process.env.CFBD_API_KEY; }
}
const patches = () => database.queries.filter((query) => query.table === "bowl_pool_games").flatMap((query) => query.calls).filter(([name]) => name === "update").map(([, args]) => args[0]);
const finalPatch = () => patches().find((patch) => patch.status === "final");

test("the backup agrees: the game is saved final at once, the backup asked once with its key for this season's postseason", async () => {
  const { result, asked } = await run();
  assert.equal(result.finalizedGames, 1);
  assert.deepEqual({ away: finalPatch().away_score, home: finalPatch().home_score }, { away: Number(side(EVENT, "away").score), home: Number(side(EVENT, "home").score) });
  const backupCalls = asked.filter((call) => call.url.startsWith("https://api.collegefootballdata.com/"));
  assert.equal(backupCalls.length, 1);
  assert.match(backupCalls[0].url, /year=2025&seasonType=postseason/);
  assert.equal(backupCalls[0].auth, "Bearer fixture-key");
});

test("the sources disagree: nothing is graded, the wait is marked, and the Commissioner is told both scores", async () => {
  const away = Number(side(EVENT, "away").score);
  const { result } = await run({ backup: [backupOf(EVENT, { awayPoints: away + 3 })], seenMinutesAgo: 90 });
  assert.equal(result.finalizedGames, 0, "even long past the wait, a disagreement is never graded");
  assert.equal(result.scoreDisagreements, 1);
  assert.equal(finalPatch(), undefined);
  const warning = database.rpcCalls.find((call) => call.name === "record_operational_warning" && /disagree/.test(call.args.target_message));
  assert.match(warning?.args.target_message ?? "", /disagree/);
  assert.equal(warning.args.target_details.bowl, espnHeadline(EVENT));
  assert.deepEqual([warning.args.target_details.espn, warning.args.target_details.backup], [`${away}-${side(EVENT, "home").score}`, `${away + 3}-${side(EVENT, "home").score}`]);
});

test("the backup does not have it final yet: the game waits, then after the wait ESPN's score is saved alone and the Commissioner is told", async () => {
  const first = await run({ backup: [backupOf(EVENT, { completed: false })] });
  assert.equal(first.result.finalizedGames, 0);
  assert.equal(first.result.heldForScoreBackup, 1);
  assert.ok(patches().some((patch) => typeof patch.espn_final_seen_at === "string"), "the first sighting of ESPN's final is kept");
  const during = await run({ backup: 503, seenMinutesAgo: BACKUP_WAIT_MINUTES - 5 });
  assert.equal(during.result.finalizedGames, 0, "an unreachable backup waits too");
  const after = await run({ backup: [], seenMinutesAgo: BACKUP_WAIT_MINUTES + 1 });
  assert.equal(after.result.finalizedGames, 1);
  assert.equal(after.result.savedOnEspnAlone, 1);
  assert.ok(database.rpcCalls.some((call) => call.name === "record_operational_warning" && /ESPN's score alone/.test(call.args.target_message)));
});

test("no backup set up: ESPN's final is saved at once and the backup is never asked", async () => {
  const { result, asked } = await run({ key: null });
  assert.equal(result.finalizedGames, 1);
  assert.ok(asked.every((call) => !call.url.includes("collegefootballdata")));
});

test("ESPN takes its final back: the wait is cleared, and the backup is not asked", async () => {
  const live = { ...EVENT, status: { type: { name: "STATUS_IN_PROGRESS", completed: false } }, competitions: [{ ...EVENT.competitions[0], status: { type: { name: "STATUS_IN_PROGRESS", completed: false } } }] };
  const { result, asked } = await run({ espn: live, seenMinutesAgo: 10 });
  assert.equal(result.finalizedGames, 0);
  assert.ok(patches().some((patch) => patch.espn_final_seen_at === null));
  assert.ok(asked.every((call) => !call.url.includes("collegefootballdata")));
});
