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
const setUp = ({ recovered = [], configurationRun = null, preflight = [], configChecks = [], checklist = null } = {}) => {
  fixture.events = [];
  const evaluated = [];
  let healthReads = 0;
  fixture.handlers = {
    checkAutomationHealth: () => ({ providerAllowance: null, read: ++healthReads }),
    recoverCriticalWorkerWork: () => recovered,
    getSeasonBootstrapStatus: () => ({}),
    runExternalConfigurationChecks: () => configChecks,
    checkBowlPoolHealth: () => null,
    evaluateWatchdogSignals: (input) => { evaluated.push(input); return []; },
    notifyCommissioners: () => [],
    weeklyNoteDue: () => false,
    freeLimitsDue: () => false,
    checkNflDisruptions: () => ({}),
    checkScoreCorrections: () => ({}),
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
    if (table === "automation_alerts" && !insert && !update) return { data: [], error: null };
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
