import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// The real watchdog run (runAutomationWatchdog) with each thing it calls replaced by a recorder, so these tests read the
// order things happen in and what is handed on: its run and pulse come before any diagnostic, a recovery is followed by a
// fresh health read, the daily configuration check feeds the alerts, and the Week 1 note is recorded before it is sent.
const fixture = globalThis.watchdogRun = {
  events: [],
  handlers: {},
  call(module, name, args) {
    fixture.events.push(`${module}:${name}`);
    const handler = fixture.handlers[name];
    return handler ? handler(...args) : undefined;
  },
};
const STUBS = {
  "@/lib/automation-health": ["checkAutomationHealth"],
  "@/lib/watchdog-status": ["getWatchdogStatus"],
  "@/lib/critical-worker-recovery": ["recoverCriticalWorkerWork"],
  "@/lib/full-schedule-bootstrap": ["getSeasonBootstrapStatus"],
  "@/lib/launch-preflight": ["runExternalConfigurationChecks"],
  "@/lib/sync-run": ["finishSyncRun"],
  "@/lib/bowl-pool-health": ["checkBowlPoolHealth"],
  "@/lib/critical-worker-heartbeat-recorder": ["recordAutomationWorkerHeartbeat"],
  "@/lib/operational-warnings": ["noteOperationalWarning"],
  "@/lib/watchdog-notify": ["noteCommissioners", "notifyCommissioners"],
  "@/lib/weekly-commissioner-note.js": ["weeklyNoteDue"],
  "@/lib/free-limit-warnings.js": ["composeLimitWarning", "freeLimitsDue", "newWarnings"],
  "@/lib/account-capacity": ["loadAccountCapacity"],
  "@/lib/weekly-commissioner-note-send": ["sendWeeklyCommissionerNote", "weeklyNoteActive"],
  "@/lib/nfl-disruption-autopilot": ["checkNflDisruptions"],
  "@/lib/score-correction-autopilot": ["checkScoreCorrections"],
  "@/lib/opening-week-load": ["loadOpeningWeekChecklist"],
};
const stubSource = (module, names) => names.map((name) => `export const ${name} = (...args) => globalThis.watchdogRun.call(${JSON.stringify(module.replace("@/lib/", ""))}, ${JSON.stringify(name)}, args);`).join("\n");
// The rules stay real; only the alert evaluation is recorded, so a test can read what it was given.
const rules = `export * from ${JSON.stringify(new URL("../src/lib/watchdog-rules.js", import.meta.url).href)};\n${stubSource("@/lib/watchdog-rules", ["evaluateWatchdogSignals"])}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase-admin") return { url: "data:text/javascript,export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.watchdogRun.database[name](...args) });", shortCircuit: true };
    if (specifier === "@/lib/watchdog-rules") return { url: `data:text/javascript,${encodeURIComponent(rules)}`, shortCircuit: true };
    if (STUBS[specifier]) return { url: `data:text/javascript,${encodeURIComponent(stubSource(specifier, STUBS[specifier]))}`, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { runAutomationWatchdog } = await import("../src/lib/automation-watchdog.ts");

const DECEMBER = new Date("2026-12-04T15:00:00Z");   // outside August and September, so no Week 1 check
const setUp = ({ recovered = [], configurationRun = null, preflight = [], configChecks = [], checklist = null, signals = [], alerts = [], failWrite = () => false } = {}) => {
  fixture.events = [];
  const evaluated = [];
  let healthReads = 0;
  fixture.handlers = {
    checkAutomationHealth: () => ({ providerAllowance: null, read: ++healthReads }),
    recoverCriticalWorkerWork: () => recovered,
    getSeasonBootstrapStatus: () => ({}),
    runExternalConfigurationChecks: () => configChecks,
    checkBowlPoolHealth: () => null,
    evaluateWatchdogSignals: (input) => { evaluated.push(input); return signals; },
    notifyCommissioners: () => ["commissioner"],
    weeklyNoteDue: () => false,
    freeLimitsDue: () => false,
    checkNflDisruptions: () => ({}),
    checkScoreCorrections: async () => ({}),
    loadOpeningWeekChecklist: () => checklist,
  };
  fixture.database = recordingDatabase((table, calls) => {
    const insert = calls.find(([name]) => name === "insert")?.[1][0];
    const update = calls.find(([name]) => name === "update")?.[1][0];
    const jobType = calls.find(([name, args]) => name === "eq" && args[0] === "job_type")?.[1][1];
    if (insert) fixture.events.push(`db:${table}:insert:${insert.job_type ?? insert.signal_key}`);
    else if (update) fixture.events.push(`db:${table}:update:${Object.keys(update.details ?? update).join(",")}`);
    if (table === "sync_runs" && insert) return { data: { id: `${insert.job_type}-run` }, error: null };
    if (table === "sync_runs" && !update && jobType === "configuration_drift") return { data: configurationRun, error: null };
    if ((insert || update) && failWrite(table, insert ?? update)) return { data: null, error: { message: "write refused" } };
    if (table === "automation_alerts" && insert) return { data: { id: `alert-${insert.signal_key}`, signal_key: insert.signal_key, notified_at: null, notification_attempted_at: null }, error: null };
    if (table === "automation_alerts" && !insert && !update) return { data: alerts, error: null };
    return { data: null, error: null };
  }, {
    rpc: (name) => {
      fixture.events.push(`rpc:${name}`);
      return name === "automation_preflight" ? { data: preflight, error: null } : { data: 0, error: null };
    },
  });
  return { evaluated, healthReads: () => healthReads };
};
const position = (event) => {
  const index = fixture.events.indexOf(event);
  assert.notEqual(index, -1, `${event} happened (events: ${fixture.events.join(" | ")})`);
  return index;
};

test("the watchdog records its run and its pulse before any diagnostic, so a slow check cannot make it look dead", async () => {
  setUp();
  await runAutomationWatchdog(DECEMBER);
  const receipt = position("db:sync_runs:insert:watchdog");
  const pulse = position("critical-worker-heartbeat-recorder:recordAutomationWorkerHeartbeat");
  assert.ok(receipt < pulse, "the run is recorded first");
  for (const diagnostic of ["automation-health:checkAutomationHealth", "rpc:automation_preflight", "bowl-pool-health:checkBowlPoolHealth"]) {
    assert.ok(pulse < position(diagnostic), `the pulse comes before ${diagnostic}`);
  }
});

test("after a recovery the watchdog reads health again and judges by that, never by the hopeful attempt", async () => {
  const quiet = setUp();
  await runAutomationWatchdog(DECEMBER);
  assert.equal(quiet.healthReads(), 1, "nothing recovered, one health read");
  assert.equal(quiet.evaluated[0].health.read, 1);

  const recovering = setUp({ recovered: [{ job: "scores", status: "recovered" }] });
  await runAutomationWatchdog(DECEMBER);
  assert.equal(recovering.healthReads(), 2, "read again after the recovery");
  assert.ok(position("critical-worker-recovery:recoverCriticalWorkerWork") < fixture.events.lastIndexOf("automation-health:checkAutomationHealth"));
  assert.equal(recovering.evaluated[0].health.read, 2, "the alerts are judged on the fresh read");
});

test("the daily configuration check runs the external checks, keeps its own receipt, and hands them to the alerts with the database preflight", async () => {
  const preflight = [{ check_id: "cron-scores", passed: true }];
  const failing = [{ check_id: "vercel-env", label: "Vercel settings", passed: false, detail: "A key is missing.", group: "providers" }];
  const due = setUp({ preflight, configChecks: failing, configurationRun: null });
  await runAutomationWatchdog(DECEMBER);
  assert.ok(position("db:sync_runs:insert:configuration_drift") < position("launch-preflight:runExternalConfigurationChecks"), "the receipt is opened first");
  assert.ok(fixture.events.includes("db:sync_runs:update:checks,status"), "the result is saved on its receipt");
  assert.deepEqual(due.evaluated[0].preflightChecks, [...preflight, ...failing]);

  const saved = [{ check_id: "vercel-env", passed: true }];
  const recent = setUp({ preflight, configChecks: failing, configurationRun: { status: "success", started_at: new Date(DECEMBER.getTime() - 60 * 60 * 1000).toISOString(), details: { checks: saved } } });
  await runAutomationWatchdog(DECEMBER);
  assert.equal(fixture.events.includes("launch-preflight:runExternalConfigurationChecks"), false, "checked an hour ago: not again");
  assert.deepEqual(recent.evaluated[0].preflightChecks, [...preflight, ...saved], "the last result still counts");
});

test("the Week 1 readiness note is recorded on the watchdog run before it is sent, so a run cut short never sends it twice", async () => {
  const checklist = {
    season: 2027,
    periods: [{ id: "w1", display_name: "Week 1", display_order: 1, period_type: "regular" }],
    games: [{ scoring_period_id: "w1", line_lock_at: "2027-09-09T12:00:00Z", status: "scheduled" }],
    status: "attention",
    checks: [{ label: "Official lines", detail: "Not loaded", state: "attention" }],
    automationAvailable: true,
  };
  setUp({ checklist });
  const details = await runAutomationWatchdog(new Date("2027-09-03T12:00:00Z"));
  assert.ok(position("opening-week-load:loadOpeningWeekChecklist") < position("db:sync_runs:update:openingReadiness"));
  assert.ok(position("db:sync_runs:update:openingReadiness") < position("watchdog-notify:noteCommissioners"), "recorded before it is sent");
  assert.deepEqual(details.openingReadiness.sent, ["first"]);
});

// ---- Incidents: an alert goes out only once its attempt time is saved, and one bad write never stops the other incidents.
const signal = (key) => ({ key, severity: "critical", title: `${key} stopped`, detail: "fixture" });
let warned = [];
const recordWarnings = () => { warned = []; fixture.handlers.noteOperationalWarning = (source, message) => { if (source === "watchdog") warned.push(message); }; };

test("a new incident is opened, its attempt time saved, and only then sent to the Commissioner", async () => {
  setUp({ signals: [signal("scores")] });
  const details = await runAutomationWatchdog(DECEMBER);
  assert.ok(position("db:automation_alerts:insert:scores") < position("db:automation_alerts:update:notification_attempted_at"));
  assert.ok(position("db:automation_alerts:update:notification_attempted_at") < position("watchdog-notify:notifyCommissioners"), "attempt saved before the send");
  assert.ok(position("watchdog-notify:notifyCommissioners") < position("db:automation_alerts:update:notified_at,notification_recipients,notification_error"));
  assert.deepEqual({ opened: details.opened, notified: details.notified, bookkeepingFailures: details.bookkeepingFailures }, { opened: 1, notified: 1, bookkeepingFailures: 0 });
});

test("if the attempt time cannot be saved the alert is not sent, the failure is counted and raised, and the next incident still goes", async () => {
  setUp({ signals: [signal("scores"), signal("lines")], failWrite: (table, row) => table === "automation_alerts" && "notification_attempted_at" in row && fixture.events.filter((event) => event.endsWith(":notification_attempted_at")).length === 1 });
  recordWarnings();
  const details = await runAutomationWatchdog(DECEMBER);
  assert.equal(fixture.events.filter((event) => event === "watchdog-notify:notifyCommissioners").length, 1, "only the second incident is sent");
  assert.ok(position("db:automation_alerts:insert:lines") < position("watchdog-notify:notifyCommissioners"));
  assert.deepEqual(warned, ["A watchdog alert attempt could not be recorded, so the alert was not sent."]);
  assert.deepEqual({ opened: details.opened, notified: details.notified, bookkeepingFailures: details.bookkeepingFailures }, { opened: 2, notified: 1, bookkeepingFailures: 1 });
});

test("an incident that cannot be refreshed or closed is counted and raised, never thrown, and the rest of the run finishes", async () => {
  const alerts = [
    { id: "open-scores", signal_key: "scores", notified_at: null, notification_attempted_at: null, resolved_at: null },
    { id: "open-old", signal_key: "recovered", notified_at: "2026-12-04T10:00:00Z", notification_attempted_at: "2026-12-04T10:00:00Z", resolved_at: null },
  ];
  setUp({ signals: [signal("scores")], alerts, failWrite: (table, row) => table === "automation_alerts" && ("resolved_at" in row || "last_seen_at" in row) });
  recordWarnings();
  const details = await runAutomationWatchdog(DECEMBER);
  assert.deepEqual(warned, ["Recovered watchdog incidents could not be closed.", "An open watchdog incident could not be refreshed."]);
  assert.equal(details.bookkeepingFailures, 2);
  assert.equal(details.notified, 1, "the open incident was still sent");
  assert.ok(fixture.events.includes("sync-run:finishSyncRun"), "the run still records its outcome");
});

// Audit D3 (owner, 2026-12-11): a critical incident still open is sent again after 1 hour and 3 hours; a warning is not.
test("a critical incident still open is sent again an hour on, marked as a reminder; a warning is not", async () => {
  const sentAt = new Date(DECEMBER.getTime() - 61 * 60_000).toISOString();
  const open = (key, severity) => ({ id: `open-${key}`, signal_key: key, severity, notified_at: sentAt, notification_attempted_at: sentAt, resolved_at: null });
  const sent = [];
  setUp({ signals: [signal("lines"), { ...signal("odds"), severity: "warning" }], alerts: [open("lines", "critical"), open("odds", "warning")] });
  fixture.handlers.notifyCommissioners = (sentSignal, options) => { sent.push([sentSignal.key, options?.reminder === true]); return 1; };
  const details = await runAutomationWatchdog(DECEMBER);
  assert.deepEqual(sent, [["lines", true]]);
  assert.equal(details.notified, 1);
  assert.ok(position("db:automation_alerts:update:notification_attempted_at") < position("watchdog-notify:notifyCommissioners"), "attempt saved before the send");
  assert.equal(fixture.events.some((event) => event.includes("notified_at,")), false, "the first send time stays as it was");
});
