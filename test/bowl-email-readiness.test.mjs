import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";
import { bowlDailyRecapAt, bowlGamedays, bowlMorningReminderAt, bowlMorningReminderBody, entriesStillToPick, unpickedBowlReminderAt } from "../src/lib/bowl-email-schedule.js";

// When a Bowl email may go out, run through the real readiness check with its database scripted, and the schedule rules it is queued by.
let games = [];
let lines = [];
const respond = (table, calls) => {
  const single = calls.some(([name]) => name === "maybeSingle");
  if (table === "bowl_pool_games") return { data: single ? games[0] ?? null : games, error: null };
  if (table === "bowl_pool_game_lines") return { data: lines, error: null };
  return { data: [], error: null };
};
globalThis.bowlReadinessFixture = { database: recordingDatabase(respond) };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.bowlReadinessFixture.database[name](...args) });", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { reminderReadiness } = await import("../src/lib/reminder-readiness.ts");
const at = async (now, run) => { mock.timers.enable({ apis: ["Date"], now: Date.parse(now) }); try { return await run(); } finally { mock.timers.reset(); } };

test("a Bowl recap goes out only when every game of the day is over (final, cancelled, postponed or no contest)", async () => {
  games = [{ status: "final" }, { status: "cancelled" }, { status: "no_contest" }, { status: "postponed" }];
  assert.deepEqual(await reminderReadiness("bowl_daily_recap", ["a", "b", "c", "d"]), { ready: true, reason: null });
  games = [{ status: "final" }, { status: "live" }];
  assert.deepEqual(await reminderReadiness("bowl_daily_recap", ["a", "b"]), { ready: false, reason: "This Bowl game day is still in progress." });
  const missing = await reminderReadiness("bowl_daily_recap", ["a", "b", "c"]);
  assert.equal(missing.terminal, true, "a recap whose game no longer exists is dropped, not retried");
  assert.equal((await reminderReadiness("bowl_daily_recap", [])).terminal, true, "a recap with no games is dropped");
});

test("a Bowl pick reminder is dropped once its game has kicked off or is no longer scheduled", async () => {
  games = [{ kickoff_at: "2026-12-20T17:00:00Z", status: "scheduled" }];
  assert.deepEqual(await at("2026-12-20T14:00:00Z", () => reminderReadiness("bowl_pick_due", ["g"])), { ready: true, reason: null });
  const kickedOff = await at("2026-12-20T17:00:01Z", () => reminderReadiness("bowl_pick_due", ["g"]));
  assert.deepEqual({ ready: kickedOff.ready, terminal: kickedOff.terminal }, { ready: false, terminal: true });
  games = [{ kickoff_at: "2026-12-20T17:00:00Z", status: "postponed" }];
  assert.equal((await at("2026-12-20T14:00:00Z", () => reminderReadiness("bowl_pick_due", ["g"]))).terminal, true);
  assert.equal((await reminderReadiness("bowl_pick_due", [])).terminal, true, "a reminder names at least one game");
});

test("the morning nudge names the day's games, and goes out while any of them is still open", async () => {
  games = [{ kickoff_at: "2026-12-20T17:00:00Z", status: "final" }, { kickoff_at: "2026-12-20T21:00:00Z", status: "scheduled" }];
  assert.deepEqual(await at("2026-12-20T18:00:00Z", () => reminderReadiness("bowl_pick_due", ["g", "h"])), { ready: true, reason: null });
  const allStarted = await at("2026-12-20T21:00:01Z", () => reminderReadiness("bowl_pick_due", ["g", "h"]));
  assert.deepEqual({ ready: allStarted.ready, terminal: allStarted.terminal }, { ready: false, terminal: true });
});

test("the morning nudge: 10 AM Eastern, only on a day whose first game kicks off after 1 PM Eastern, naming the day's bowls", () => {
  assert.equal(bowlMorningReminderAt("2026-12-20", ["2026-12-21T01:00:00Z", "2026-12-20T19:00:00Z"]), "2026-12-20T15:00:00.000Z", "a 2 PM first kickoff: 10 AM");
  assert.equal(bowlMorningReminderAt("2026-12-20", ["2026-12-20T18:00:00Z", "2026-12-20T22:00:00Z"]), null, "a 1 PM first kickoff: its own reminder lands at 10 AM");
  assert.equal(bowlMorningReminderAt("2026-12-20", []), null, "no announced time, no nudge");
  assert.equal(bowlMorningReminderBody(["Cure Bowl", "Gasparilla Bowl", "Boca Raton Bowl"]), "Today: Cure Bowl, Gasparilla Bowl and Boca Raton Bowl. You still have a Bowl Pool pick to make before kickoff.");
  assert.equal(bowlMorningReminderBody(["Cure Bowl"]), "Today: Cure Bowl. You still have a Bowl Pool pick to make before kickoff.");
  assert.equal(bowlMorningReminderBody([""]), "You still have a Bowl Pool pick to make before today's kickoffs.");
});

test("a Bowl pick reminder goes to the entries missing a pick for one of its games still open, and no one else", () => {
  const entries = [{ id: "all-in" }, { id: "half" }, { id: "none" }, { id: "missed-the-early-one" }];
  const games = [{ id: "early", kickoff_at: "2026-12-20T17:00:00Z", status: "scheduled" }, { id: "late", kickoff_at: "2026-12-20T21:00:00Z", status: "scheduled" }, { id: "off", kickoff_at: "2026-12-20T23:00:00Z", status: "postponed" }];
  const picks = [{ entry_id: "all-in", game_id: "early" }, { entry_id: "all-in", game_id: "late" }, { entry_id: "half", game_id: "early" }, { entry_id: "missed-the-early-one", game_id: "late" }];
  const names = (now) => entriesStillToPick(entries, games, picks, new Date(now)).map((entry) => entry.id);
  assert.deepEqual(names("2026-12-20T15:00:00Z"), ["half", "none", "missed-the-early-one"], "10 AM: both games open; a postponed game asks nothing");
  assert.deepEqual(names("2026-12-20T18:00:00Z"), ["half", "none"], "after the early kickoff only the late game counts");
  assert.deepEqual(names("2026-12-20T21:30:00Z"), [], "nothing left open, no one to remind");
});

test("the Bowl lines email waits until every playable game's line is locked, and ignores games that will not be played", async () => {
  games = [{ id: "a", line_lock_at: "2026-12-20T13:00:00Z", status: "scheduled" }, { id: "b", line_lock_at: "2026-12-20T13:00:00Z", status: "scheduled" }, { id: "c", line_lock_at: "2026-12-20T13:00:00Z", status: "postponed" }];
  lines = [{ game_id: "a", locked_at: "2026-12-20T13:00:00Z" }];
  assert.equal((await at("2026-12-20T15:00:00Z", () => reminderReadiness("bowl_line_lock", ["a", "b", "c"]))).ready, false, "b has no locked line yet");
  lines = [{ game_id: "a", locked_at: "2026-12-20T13:00:00Z" }, { game_id: "b", locked_at: "2026-12-20T13:00:01Z" }];
  assert.equal((await at("2026-12-20T15:00:00Z", () => reminderReadiness("bowl_line_lock", ["a", "b", "c"]))).ready, true, "the postponed game does not hold it back");
  assert.equal((await at("2026-12-20T12:00:00Z", () => reminderReadiness("bowl_line_lock", ["a", "b", "c"]))).ready, false, "not before the lines are due to lock");
  games = [{ id: "c", line_lock_at: "2026-12-20T13:00:00Z", status: "cancelled" }];
  assert.equal((await reminderReadiness("bowl_line_lock", ["c"])).terminal, true, "nothing playable is left: dropped");
});

test("the daily recap is queued for 5 AM Eastern the morning after a game day, and the pick reminder three hours before kickoff", () => {
  assert.equal(bowlDailyRecapAt("2026-12-20"), "2026-12-21T10:00:00.000Z");   // winter: Eastern is UTC-5
  assert.equal(bowlDailyRecapAt("2027-01-01"), "2027-01-02T10:00:00.000Z");
  assert.equal(unpickedBowlReminderAt("2026-12-20T17:00:00Z"), "2026-12-20T14:00:00.000Z");
  // a game day is the Eastern calendar day: a 9 PM Eastern kickoff belongs to that evening, not to the next UTC day
  assert.deepEqual(bowlGamedays([{ kickoff_at: "2026-12-21T02:00:00Z" }, { kickoff_at: "2026-12-20T17:00:00Z" }, { kickoff_at: "2026-12-22T01:00:00Z" }]), ["2026-12-20", "2026-12-21"]);
});
