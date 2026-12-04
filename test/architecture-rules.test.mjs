import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Rules about how the code is put together, checked by reading it. These are lint-style on purpose: each says something that must hold for every
// route or module of a kind, which no single behavior test can show. A test of what a function DOES belongs beside that function and runs it.
// (AGENTS.md: never match the text of the stylesheet or of a component's markup; add a screenshot state instead.)
const source = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

// Run, not read: the Season Snapshot route's sign-in (season-snapshot-route.test.mjs), the browser's Sentry filter (sentry-setup.test.mjs), the
// server credential and the preflight's fallback check (server-credential.test.mjs, launch-preflight-run.test.mjs), the score worker, Bowl sync
// and line lock saving through their atomic functions (score-tier-worker, bowl-espn-final-and-cancellation, line-lock-run), the run-outcome
// helper's retry (sync-run-outcome.test.mjs) and the watchdog's incident bookkeeping (watchdog-run.test.mjs).

// ---- Every automation job records how its run ended through the one checked helper
const AUTOMATION_FILES = { finalScores: "sync-final-scores", watchdog: "automation-watchdog", bootstrap: "full-schedule-bootstrap", reconciliation: "full-schedule-reconciliation" };
const automationSources = Promise.all(Object.entries(AUTOMATION_FILES).map(async ([name, file]) => [name, await source(`src/lib/${file}.ts`)])).then(Object.fromEntries);

test("run outcomes are recorded through one checked helper, never a bare write whose error is ignored", async () => {
  const { finalScores, watchdog, bootstrap, reconciliation } = await automationSources;
  for (const [name, source] of [["sync-final-scores", finalScores], ["full-schedule-bootstrap", bootstrap], ["full-schedule-reconciliation", reconciliation], ["automation-watchdog", watchdog]]) {
    assert.match(source, /finishSyncRun\(/, `${name} must use finishSyncRun`);
    assert.doesNotMatch(source, /^\s*await supabaseAdmin\s*\.from\("sync_runs"\)\s*\.update\([\s\S]{0,400}?\)\s*\.eq\("id", run(\.data)?\.id\);/m, `${name} must not ignore run-outcome write errors`);
  }
});

// The ESPN Bowl schedule pull's rules (a locked line is never replaced, curated names and order are kept, a linked game follows ESPN) are behaviour tests in
// bowl-schedule-sync.test.mjs and bowl-pool-espn-schedule.test.mjs.
