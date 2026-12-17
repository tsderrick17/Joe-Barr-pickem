import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The Commissioner's Messages page, read through the real route with the database scripted. A Bowl Pool season schedules 50+ messages
// weeks ahead; one "newest 50" list filled up with them, so the page said "Sent · 0" and no delivery problems while messages were going
// out (2026-12-16). Now every message still to go out comes soonest first, and the recently handled ones come too.
const row = (id, status, scheduledFor, deliveries = []) => ({ id, category: "bowl_pick_due", audience: "all_active", title: "Bowl Pool pick due soon", body: "", scheduled_for: scheduledFor, status, suppression_reason: null, sent_at: null, cancelled_at: null, created_at: "2026-12-07T09:00:00Z", email_reminder_deliveries: deliveries });
const day = (n) => new Date(Date.UTC(2026, 11, 17 + n, 18)).toISOString();
const UPCOMING = Array.from({ length: 70 }, (_, i) => row(`up-${i}`, "scheduled", day(1 + Math.floor(i / 2))));
const HANDLED = Array.from({ length: 10 }, (_, i) => row(`done-${i}`, "sent", day(-1 - i), [{ status: "sent" }, { status: i === 0 ? "failed" : "sent" }]));
let database;
const respond = (table, calls) => {
  assert.equal(table, "push_reminders");
  const upcoming = calls.some(([name, [column, values]]) => name === "in" && column === "status" && values.includes("scheduled"));
  const handled = calls.some(([name, [column, op, values]]) => name === "not" && column === "status" && op === "in" && values === "(scheduled,sending)");
  assert.ok(upcoming !== handled, "each list asks for one side only");
  const limit = calls.find(([name]) => name === "limit")?.[1][0];
  const ascending = calls.find(([name]) => name === "order")?.[1][1]?.ascending;
  const rows = upcoming ? [...UPCOMING].sort((a, b) => (a.scheduled_for < b.scheduled_for ? -1 : 1)) : [...HANDLED].sort((a, b) => (a.scheduled_for < b.scheduled_for ? 1 : -1));
  assert.equal(ascending, upcoming, "still to go out: soonest first; handled: newest first");
  return { data: rows.slice(0, limit), error: null };
};
globalThis.remindersListFixture = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/require-commissioner") return { url: "data:text/javascript,export const commissionerAccess = async () => ({ ok: true, player: { id: 'commissioner-1' } });", shortCircuit: true };
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.remindersListFixture.database[name](...args) });", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { NextRequest } = await import("next/server.js");
const { GET } = await import("../src/app/api/admin/reminders/route.ts");

test("the Messages page gets every message still to go out and the recent sent ones, however many are scheduled ahead", async () => {
  database = recordingDatabase(respond); remindersListFixture.database = database;
  const response = await GET(new NextRequest("http://localhost/api/admin/reminders"));
  assert.equal(response.status, 200);
  const { reminders } = await response.json();
  const scheduled = reminders.filter((reminder) => reminder.status === "scheduled");
  const sent = reminders.filter((reminder) => reminder.status === "sent");
  assert.equal(scheduled.length, 70, "all 70 still to go out, not the newest 50");
  assert.equal(scheduled[0].id, "up-0", "the next one to go out is there");
  assert.equal(sent.length, 10, "the sent ones are there too");
  assert.equal(sent[0].emailFailed, 1, "so yesterday's failed delivery counts toward Delivery problems");
});

test("a database error still answers plainly", async () => {
  database = recordingDatabase(() => ({ data: null, error: { message: "down" } })); remindersListFixture.database = database;
  const response = await GET(new NextRequest("http://localhost/api/admin/reminders"));
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "Reminder history could not be loaded." });
});
