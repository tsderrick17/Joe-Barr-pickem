import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("a weekly keepalive re-enables every scheduled workflow so GitHub's 60-day idle rule never stops backups", async () => {
  const keepalive = await read(".github/workflows/scheduled-workflow-keepalive.yml");
  assert.match(keepalive, /schedule:\s*\n\s*- cron: "41 12 \* \* 2"/);
  assert.match(keepalive, /permissions:\s*\n\s*actions: write/);
  assert.match(keepalive, /gh api --method PUT "repos\/\$\{REPO\}\/actions\/workflows\/\$\{workflow\}\/enable"/);
  // It keeps itself alive along with every other scheduled workflow.
  for (const workflow of ["scheduled-workflow-keepalive.yml", "database-backup.yml", "weekly-production-smoke.yml", "isolated-integration.yml", "isolated-project-keepalive.yml", "monthly-upgrade-rehearsal.yml"]) {
    assert.ok(keepalive.includes(workflow), `${workflow} is kept enabled`);
  }
  assert.doesNotMatch(keepalive, /contents: write|git commit|git push/, "it never commits");
});

test("every scheduled workflow is covered by the keepalive", async () => {
  const keepalive = await read(".github/workflows/scheduled-workflow-keepalive.yml");
  const { readdir } = await import("node:fs/promises");
  const files = await readdir(new URL("../.github/workflows/", import.meta.url));
  for (const file of files.filter((name) => name.endsWith(".yml"))) {
    const text = await read(`.github/workflows/${file}`);
    if (/\n\s*schedule:\s*\n\s*- cron:/.test(text)) assert.ok(keepalive.includes(file), `${file} has a schedule but is not kept alive`);
  }
});

// The backup health check's token fallback runs for real in backup-health-route.test.mjs; the Bowl schedule's season-year
// default and the season label in bowl-schedule-route.test.mjs.
