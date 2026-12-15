import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { measure } from "../scripts/css-report.mjs";

// Rules for the repository itself, not the app: each reads files and checks one rule. They share a file because each is a few lines
// and a test file is a process of its own.
const root = new URL("../", import.meta.url);

// 2026-12-05 a merge helper left Git's conflict markers in docs/DECISION_LOG.md and nothing noticed. No committed text file may hold them.
test("no committed file holds an unresolved merge conflict", () => {
  const TEXT = /\.(?:md|mjs|js|ts|tsx|css|json|sql|ya?ml|html|txt)$/;
  const MARKER = /^(?:<{7} |>{7} |={7}$)/m;
  const files = execFileSync("git", ["ls-files"], { encoding: "utf8", cwd: root }).split("\n").filter((file) => TEXT.test(file) && !file.endsWith(".snap"));
  const broken = files.filter((file) => { try { return MARKER.test(readFileSync(new URL(file, root), "utf8")); } catch { return false; } });
  assert.deepEqual(broken, []);
});

test("npm install scripts are explicitly approved and pinned", () => {
  const packageJson = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
  assert.deepEqual(packageJson.allowScripts, {
    "@sentry/cli@2.58.6": true,
    "unrs-resolver@1.12.2": true,
  });
});

// What a test may pin. The screenshot suite (test/visual) fails on any pixel change to a state, more strictly than a
// regular expression over rule text, and without breaking on a harmless refactor. So a test never matches the text of
// the stylesheet: add or extend a screenshot state instead (docs/VIEW_STATES.md). The one allowance is the
// stylesheet budget below, which measures the stylesheet with scripts/css-report.mjs rather than matching its text.
test("no test matches the text of the stylesheet", async () => {
  const files = (await readdir(new URL(".", import.meta.url))).filter((name) => name.endsWith(".test.mjs") && name !== "house-rules.test.mjs");
  const offenders = [];
  for (const name of files) {
    const source = await readFile(new URL(name, import.meta.url), "utf8");
    if (/src\/(styles\/[\w.-]+|app\/globals)\.css/.test(source) || /readStylesheet(Sync)?\b/.test(source)) offenders.push(name);
  }
  assert.deepEqual(offenders, [], `These tests read the stylesheet's text. Use a screenshot state instead (docs/VIEW_STATES.md): ${offenders.join(", ")}`);
});

// The stylesheet's messiness may only go down. Lower the numbers in
// test/stylesheet-budget.json whenever a change reduces them; never raise them.
// See `node scripts/css-report.mjs` for where each count comes from.
test("the stylesheet stays within its budget", async () => {
  const budget = JSON.parse(await readFile(new URL("./stylesheet-budget.json", import.meta.url), "utf8"));
  const { totals } = measure();
  for (const [metric, limit] of Object.entries(budget)) {
    assert.ok(totals[metric] <= limit, `${metric} is ${totals[metric]}, over the budget of ${limit}. Edit the rule where it lives instead of adding another (see scripts/css-report.mjs).`);
  }
});

test("migrations use pg_cron functions instead of mutating its protected catalog", async () => {
  const directory = new URL("supabase/migrations/", root);
  for (const file of (await readdir(directory)).filter((name) => name.endsWith(".sql"))) {
    assert.doesNotMatch(
      await readFile(new URL(file, directory), "utf8"),
      /\b(?:delete\s+from|insert\s+into|update)\s+cron\.job\b/i,
      `${file} must use cron.schedule/cron.unschedule rather than writing cron.job`,
    );
  }
});

test("monitoring guidance matches the specialized production monitors", async () => {
  const [monitoring, sop] = await Promise.all([
    readFile(new URL("docs/uptime-monitoring.md", root), "utf8"),
    readFile(new URL("docs/SOP_INDEX.md", root), "utf8"),
  ]);
  assert.match(monitoring, /PickemJB line-lock workers/);
  assert.match(monitoring, /PickemJB score workers/);
  assert.match(monitoring, /PickemJB reminder workers/);
  assert.match(monitoring, /PickemJB settlement freshness/);
  assert.doesNotMatch(monitoring, /PickemJB critical workers/);
  assert.doesNotMatch(sop, /PickemJB critical workers/);
});
