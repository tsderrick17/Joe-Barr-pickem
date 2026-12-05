import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The real delivery (deliverEmailReminder) of a playoff day recap, with the database scripted and the mail provider recorded: it goes to every
// active player with email on who chose either the weekly recap or the playoff-day recap, and to no one who turned both off.
const PLAYERS = [
  { id: "weekly", notification_email: "weekly@fixture.invalid", email_notifications_enabled: true, email_weekly_recap_enabled: true, email_playoff_day_recap_enabled: false },
  { id: "playoff", notification_email: "playoff@fixture.invalid", email_notifications_enabled: true, email_weekly_recap_enabled: false, email_playoff_day_recap_enabled: true },
  { id: "both", notification_email: "both@fixture.invalid", email_notifications_enabled: true, email_weekly_recap_enabled: true, email_playoff_day_recap_enabled: true },
  { id: "neither", notification_email: "neither@fixture.invalid", email_notifications_enabled: true, email_weekly_recap_enabled: false, email_playoff_day_recap_enabled: false },
  { id: "unset", notification_email: "unset@fixture.invalid", email_notifications_enabled: true, email_weekly_recap_enabled: null, email_playoff_day_recap_enabled: null },
];
let nextReceipt = 1;
const respond = (table, calls) => {
  const insert = calls.find(([name]) => name === "insert")?.[1][0];
  if (table === "players") {
    const ids = calls.find(([name, args]) => name === "in" && args[0] === "id")?.[1][1];
    return { data: ids ? PLAYERS.filter((player) => ids.includes(player.id)) : PLAYERS.map(({ id }) => ({ id })), error: null };
  }
  if (table === "email_reminder_deliveries" && insert) return { data: { id: `receipt-${nextReceipt++}`, ...insert, status: "sending", attempt_count: 1 }, error: null };
  return { data: null, error: null };
};
globalThis.playoffAudienceFixture = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/supabase-admin") return shim("export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.playoffAudienceFixture.database[name](...args) });");
    if (specifier === "@/lib/player-push") return shim("export const sendPushToPlayers = async () => undefined;");
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
process.env.BREVO_API_KEY = "fixture-key";
process.env.BREVO_SENDER_EMAIL = "sender@fixture.invalid";
const { deliverEmailReminder } = await import("../src/lib/email-reminders.ts");

test("a playoff day recap goes to everyone who chose the weekly recap or the playoff-day recap, and to no one who chose neither", async () => {
  const sentTo = [];
  globalThis.playoffAudienceFixture.database = recordingDatabase(respond);
  mock.method(console, "warn", () => undefined);
  mock.method(globalThis, "fetch", async (url, init) => { sentTo.push(JSON.parse(init.body).to[0].email); return { ok: true, status: 201, json: async () => ({ messageId: `m-${sentTo.length}` }) }; });
  try {
    const snapshot = { kind: "playoff_day_recap", week: "Wild Card", day: "Sunday", standings: [], weeklySummary: [], survivor: { in: 0, out: 0 } };
    const result = await deliverEmailReminder({ id: "recap-1", category: "playoff_day_recap", audience: "all_active", title: "Wild Card recap", body: "Results are in.", automation_key: null, recap_snapshot: snapshot });
    assert.deepEqual(sentTo.sort(), ["both@fixture.invalid", "playoff@fixture.invalid", "weekly@fixture.invalid"]);
    assert.equal(result.sent, 3);
  } finally { mock.restoreAll(); }
});
