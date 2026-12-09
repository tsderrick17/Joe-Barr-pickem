import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { insertedRow, recordingDatabase } from "./helpers/recording-database.mjs";

// The pool chat's two Bowl Pool moderator notes (owner, 2026-12-09): "the Bowl Pool is open" from the opening morning, and "two days left
// to join" 48 hours before the first kickoff. Each is posted once, by its key, in the season's chat, and only while entry is open.
const SEASON = { id: "bowl-26", status: "open", season_year: 2026, championship_game_id: "title" };
const GAMES = [
  { id: "first", bowl_name: "Salute to Veterans", kickoff_at: "2026-12-15T22:30:00Z", line_lock_at: "2026-12-15T13:00:00Z", status: "scheduled", time_confirmed: true },
  { id: "title", bowl_name: "National Championship", kickoff_at: "2027-01-26T00:30:00Z", line_lock_at: "2027-01-25T13:00:00Z", status: "scheduled", time_confirmed: false },
];
let games, chatError, database;
const respond = (table, calls) => {
  const one = calls.some(([name]) => name === "maybeSingle");
  if (table === "bowl_pool_seasons") return { data: [SEASON], error: null };
  if (table === "players") return { data: { id: "c1" }, error: null };
  if (table === "bowl_pool_games") return { data: games, error: null };
  if (table === "seasons") return one ? { data: { id: "season-26" }, error: null } : { data: [], error: null };
  if (table === "pool_chat_messages") return chatError?.(insertedRow(calls)) ?? { data: null, error: null };
  if (table === "push_reminders") return { data: null, error: null };
  throw new Error(`unexpected table ${table}`);
};
globalThis.bowlChatFixture = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.bowlChatFixture.database[name](...args) });", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { bowlOpenChatNote, bowlTwoDaysLeftAt, bowlTwoDaysLeftChatNote } = await import("../src/lib/bowl-opening-announcement.js");
const { ensureAutomaticBowlPoolEmails } = await import("../src/lib/automatic-bowl-pool-emails.ts");

const sweep = async (now, over = {}) => {
  games = over.games ?? GAMES; chatError = over.chatError ?? null;
  database = recordingDatabase(respond); bowlChatFixture.database = database;
  const result = await ensureAutomaticBowlPoolEmails(new Date(now));
  return { result, notes: database.queries.filter((query) => query.table === "pool_chat_messages").map((query) => insertedRow(query.calls)) };
};

test("the notes' words: plain facts, the first game and when entry closes, in Eastern time, within the chat's 280 characters", () => {
  const open = bowlOpenChatNote({ firstGame: GAMES[0] });
  const twoDays = bowlTwoDaysLeftChatNote({ firstGame: GAMES[0] });
  assert.equal(open, "The Bowl Pool is open. Claim your seat from the Bowl Pool page and pick every bowl and playoff game against the spread. Entry closes at the first kickoff: the Salute to Veterans Bowl, Tuesday, Dec 15.");
  assert.equal(twoDays, "Two days left to join the Bowl Pool. Entry closes when the Salute to Veterans Bowl kicks off, Tuesday, Dec 15 at 5:30 PM ET. Claim your seat from the Bowl Pool page.");
  for (const note of [open, twoDays]) assert.ok(note.length <= 280);
  assert.equal(bowlTwoDaysLeftAt(GAMES[0].kickoff_at), "2026-12-13T22:30:00.000Z");
});

test("the opening note is posted from the opening morning, once, as the Commissioner's moderator note in the season's chat", async () => {
  assert.deepEqual((await sweep("2026-12-07T13:59:00Z")).notes, [], "before 9 AM Eastern on Dec 7");
  const { notes, result } = await sweep("2026-12-09T15:00:00Z");
  assert.equal(notes.length, 1);
  assert.deepEqual(notes[0], { season_id: "season-26", player_id: "c1", body: bowlOpenChatNote({ firstGame: GAMES[0] }), is_moderator: true, announcement_key: "bowl:bowl-26:chat-open" });
  assert.equal(result.reason, null);
  const again = await sweep("2026-12-09T16:00:00Z", { chatError: () => ({ data: null, error: { code: "23505" } }) });
  assert.equal(again.result.reason, null, "a note already posted is quietly skipped");
});

test("the two-days note comes 48 hours before the first kickoff, not once the last day has begun, and never after a kickoff", async () => {
  const keys = async (now, over) => (await sweep(now, over)).notes.map((note) => note.announcement_key);
  assert.deepEqual(await keys("2026-12-13T22:29:00Z"), ["bowl:bowl-26:chat-open"]);
  assert.deepEqual(await keys("2026-12-13T22:30:00Z"), ["bowl:bowl-26:chat-open", "bowl:bowl-26:chat-two-days"]);
  assert.deepEqual(await keys("2026-12-14T22:30:00Z"), ["bowl:bowl-26:chat-open"], "the last day belongs to the last call");
  assert.deepEqual(await keys("2026-12-15T23:00:00Z"), [], "entry has closed");
  const unconfirmed = GAMES.map((game) => game.id === "first" ? { ...game, time_confirmed: false } : game);
  assert.deepEqual(await keys("2026-12-13T23:00:00Z", { games: unconfirmed }), ["bowl:bowl-26:chat-open"], "no confirmed time to count back from");
});

test("a chat note that fails never holds up the emails", async () => {
  const { result } = await sweep("2026-12-13T23:00:00Z", { chatError: () => ({ data: null, error: { code: "XX000" } }) });
  assert.equal(result.reason, null);
});
