import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

// The real reminder worker (sendDueReminders) with delivery, readiness and the database replaced by recorders. A run stopped while a
// reminder is being delivered lets that one finish and hands the rest back; a delivery that found no one to send to ends suppressed.
const fixture = globalThis.reminderWorkerRun = {
  claimed: [], updates: [], events: [], deliver: async () => ({}), ready: async () => ({ ready: true }),
};
const updateChain = () => {
  const record = {};
  const chain = {
    update(values) { record.values = values; return chain; },
    eq(column, value) { record[column] = value; return chain; },
    select() { return chain; },
    maybeSingle() { fixture.updates.push({ id: record.id, status: record.values.status }); fixture.events.push(`update:${record.id}:${record.values.status}`); return Promise.resolve({ data: { id: record.id }, error: null }); },
  };
  return chain;
};
globalThis.reminderWorkerDatabase = {
  rpc: async (name) => (name === "claim_due_push_reminders" ? { data: fixture.claimed, error: null } : { data: null, error: null }),
  from: (table) => { if (table !== "push_reminders") throw new Error(`unexpected table ${table}`); return updateChain(); },
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/supabase-admin") return shim("export const supabaseAdmin = globalThis.reminderWorkerDatabase;");
    if (specifier === "@/lib/email-reminders") return shim("export class ReminderPreparationError extends Error {}; export const deliverEmailReminder = (...args) => globalThis.reminderWorkerRun.deliver(...args);");
    if (specifier === "@/lib/reminder-readiness") return shim("export const reminderReadiness = (...args) => globalThis.reminderWorkerRun.ready(...args);");
    if (specifier === "@/lib/operational-warnings") return shim("export const noteOperationalWarning = async () => undefined;");
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { sendDueReminders } = await import("../src/lib/reminder-worker.ts");
const { runInExecutionContext } = await import("../src/lib/execution-context.ts");

const reminder = (id, category = "weekly_recap") => ({ id, category, audience: "all_active", title: "t", body: "b" });
const DELIVERED = { recipients: 2, sent: 2, failed: 0, skipped: 0, retryableFailed: 0, errors: [], suppressed: false, suppressionReason: null };
const setUp = (claimed, { deliver = async () => DELIVERED } = {}) => {
  Object.assign(fixture, { claimed, updates: [], events: [], deliver, ready: async () => ({ ready: true }) });
};

test("a run stopped while a reminder is being delivered lets that reminder finish, then hands the rest back untouched", async () => {
  let cancel;
  setUp([reminder("r1"), reminder("r2"), reminder("r3")], {
    deliver: async (current) => {
      fixture.events.push(`deliver:${current.id}`);
      if (current.id === "r1") cancel(new Error("deadline"));   // the deadline passes mid-delivery
      return DELIVERED;
    },
  });
  const run = runInExecutionContext(60_000, () => sendDueReminders());
  cancel = run.cancel;
  await assert.rejects(run.result, { name: "ExecutionCancelledError" });
  assert.deepEqual(fixture.events, ["deliver:r1", "update:r1:sent", "update:r2:scheduled", "update:r3:scheduled"]);
});

test("a run stopped while a reminder's readiness is read still delivers that reminder: nothing stops it between readiness and the send", async () => {
  let cancel;
  setUp([reminder("r1"), reminder("r2")], { deliver: async (current) => { fixture.events.push(`deliver:${current.id}`); return DELIVERED; } });
  fixture.ready = async () => { cancel(new Error("deadline")); return { ready: true }; };
  const run = runInExecutionContext(60_000, () => sendDueReminders());
  cancel = run.cancel;
  await assert.rejects(run.result, { name: "ExecutionCancelledError" });
  assert.deepEqual(fixture.events, ["deliver:r1", "update:r1:sent", "update:r2:scheduled"]);
});

test("readiness is asked before any delivery starts, so a run stopped before a reminder never begins it", async () => {
  const order = [];
  setUp([reminder("r1")], { deliver: async () => { order.push("deliver"); return DELIVERED; } });
  fixture.ready = async () => { order.push("ready"); return { ready: true }; };
  await sendDueReminders();
  assert.deepEqual(order, ["ready", "deliver"]);

  setUp([reminder("r1")], { deliver: async () => { throw new Error("must not deliver"); } });
  fixture.ready = async () => { fixture.events.push("ready"); return { ready: true }; };
  const stopped = runInExecutionContext(-1, () => sendDueReminders());
  await assert.rejects(stopped.result, { name: "ExecutionCancelledError" });
  assert.deepEqual(fixture.events, ["update:r1:scheduled"], "not even its readiness is read");
});

test("a Pick Due with no one left to pick ends suppressed, counted as suppressed and not as an email sent", async () => {
  setUp([reminder("r1", "pick_due")], { deliver: async () => ({ ...DELIVERED, recipients: 0, sent: 0, suppressed: true, suppressionReason: "No player has an outstanding Pick'em selection." }) });
  const result = await sendDueReminders();
  assert.deepEqual(fixture.updates, [{ id: "r1", status: "suppressed" }]);
  assert.deepEqual(result, { reminders: 1, deferred: 0, suppressed: 1, emailSent: 0, emailFailed: 0 });
});
