import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The real worker check (checkCriticalWorkerHealth) with its database scripted and no worker ever having run, so each problem it reports is
// exactly a piece of work it judged due: a passed lock time with no official line, a game 195 minutes past kickoff whose score check is not
// pushed back, a reminder due in the last day. Only games of the week in play, still scheduled or live, are read.
const NOW = new Date("2026-12-06T22:00:00Z");
const MINUTE = 60_000;
const at = (minutes) => new Date(NOW.getTime() + minutes * MINUTE).toISOString();
globalThis.workerCheckFixture = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.workerCheckFixture.database[name](...args) });", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { checkCriticalWorkerHealth } = await import("../src/lib/critical-worker-health.ts");

const WEEK = { id: "wk14", starts_at: at(-3 * 24 * 60), ends_at: at(3 * 24 * 60) };
const check = async ({ periods = [WEEK], games = [], lines = [], backoff = [], reminders = [], onlyJob } = {}) => {
  const database = recordingDatabase((table) => {
    if (table === "automation_worker_heartbeats") return { data: [], error: null };
    if (table === "scoring_periods") return { data: periods, error: null };
    if (table === "games") return { data: games, error: null };
    if (table === "game_lines") return { data: lines, error: null };
    if (table === "score_check_backoff") return { data: backoff, error: null };
    if (table === "push_reminders") return { data: reminders, error: null };
    throw new Error(`unexpected table ${table}`);
  });
  globalThis.workerCheckFixture.database = database;
  const result = await checkCriticalWorkerHealth(NOW, onlyJob);
  return { due: result.problems.map((problem) => problem.jobName), database };
};
const game = (id, { lockMinutes = 60, kickoffMinutes = 60 } = {}) => ({ id, line_lock_at: at(lockMinutes), kickoff_at: at(kickoffMinutes), status: "scheduled" });

test("with nothing due, a worker that has never run is not a problem", async () => {
  assert.deepEqual((await check({ games: [game("later")] })).due, []);
});

test("a passed lock time is line-lock work only while the game has no official line", async () => {
  assert.deepEqual((await check({ games: [game("g1", { lockMinutes: -5 })] })).due, ["line_locks"]);
  assert.deepEqual((await check({ games: [game("g1", { lockMinutes: -5 })], lines: [{ game_id: "g1" }] })).due, []);
});

test("score work is due 195 minutes after kickoff, unless the game's next check is still ahead", async () => {
  const locked = [{ game_id: "g1" }];
  assert.deepEqual((await check({ games: [game("g1", { lockMinutes: -300, kickoffMinutes: -194 })], lines: locked })).due, [], "194 minutes: not yet");
  assert.deepEqual((await check({ games: [game("g1", { lockMinutes: -300, kickoffMinutes: -196 })], lines: locked })).due, ["scores"]);
  assert.deepEqual((await check({ games: [game("g1", { lockMinutes: -300, kickoffMinutes: -196 })], lines: locked, backoff: [{ game_id: "g1", next_check_at: at(5) }] })).due, [], "pushed back");
  assert.deepEqual((await check({ games: [game("g1", { lockMinutes: -300, kickoffMinutes: -196 })], lines: locked, backoff: [{ game_id: "g1", next_check_at: at(-1) }] })).due, ["scores"], "its next check has passed");
});

test("a reminder due in the last day is reminder work, and a check for one worker reports only that worker", async () => {
  const everything = { games: [game("g1", { lockMinutes: -300, kickoffMinutes: -200 })], reminders: [{ id: "r1" }] };
  assert.deepEqual((await check(everything)).due, ["line_locks", "scores", "reminders"]);
  assert.deepEqual((await check({ ...everything, onlyJob: "scores" })).due, ["scores"]);
  const { database } = await check(everything);
  const reminderQuery = database.queries.find((query) => query.table === "push_reminders").calls;
  assert.deepEqual(reminderQuery.filter(([name]) => name === "gte" || name === "lte").map(([name, args]) => [name, args[1]]), [["gte", at(-24 * 60)], ["lte", NOW.toISOString()]]);
});

test("only games of the week in play that are still scheduled or live are read; outside a week nothing is read", async () => {
  const { database } = await check({ periods: [WEEK, { id: "wk15", starts_at: at(4 * 24 * 60), ends_at: at(10 * 24 * 60) }] });
  const games = database.queries.find((query) => query.table === "games").calls;
  assert.deepEqual(games.filter(([name]) => name === "in").map(([, args]) => args), [["scoring_period_id", ["wk14"]], ["status", ["scheduled", "live"]]]);
  const period = database.queries.find((query) => query.table === "scoring_periods").calls;
  assert.deepEqual(period.find(([name]) => name === "eq")[1], ["status", "active"]);

  const quiet = await check({ periods: [] });
  assert.equal(quiet.database.queries.some((query) => ["games", "game_lines", "score_check_backoff"].includes(query.table)), false);
});
