import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { assessBackupWorkflowRun } from "../src/lib/backup-heartbeat.js";

const now = new Date("2026-09-21T17:00:00Z");

test("backup heartbeat accepts a recent completed restore-verified workflow", () => {
  const result = assessBackupWorkflowRun({
    status: "completed",
    conclusion: "success",
    updated_at: "2026-09-21T13:30:00Z",
  }, now);
  assert.deepEqual(result, { healthy: true, reason: "current", ageSeconds: 12_600 });
});

test("backup heartbeat fails closed for failed, stale, missing, or malformed runs", () => {
  assert.equal(assessBackupWorkflowRun({ status: "completed", conclusion: "failure", updated_at: now.toISOString() }, now).healthy, false);
  assert.equal(assessBackupWorkflowRun({ status: "completed", conclusion: "success", updated_at: "2026-09-19T16:59:59Z" }, now).healthy, false, "a day missed: older than two days");
  assert.equal(assessBackupWorkflowRun({ status: "completed", conclusion: "success", updated_at: "2026-09-20T04:00:00Z" }, now).healthy, true, "yesterday's run that started hours late is still current");
  assert.deepEqual(assessBackupWorkflowRun(null, now), { healthy: false, reason: "missing" });
  assert.deepEqual(assessBackupWorkflowRun({ status: "completed", conclusion: "success", updated_at: "bad" }, now), { healthy: false, reason: "invalid" });
});

test("the newest backup file's time counts over the run's; without one the run's time is used", () => {
  const skipRun = { status: "completed", conclusion: "success", updated_at: "2026-09-21T16:00:00Z" };
  assert.equal(assessBackupWorkflowRun(skipRun, now, undefined, { created_at: "2026-09-21T09:00:00Z" }).ageSeconds, 8 * 3600);
  assert.equal(assessBackupWorkflowRun(skipRun, now, undefined, { created_at: "2026-09-19T09:00:00Z" }).healthy, false);
  assert.equal(assessBackupWorkflowRun(skipRun, now, undefined, null).ageSeconds, 3600);
  assert.equal(assessBackupWorkflowRun({ ...skipRun, conclusion: "failure" }, now, undefined, { created_at: "2026-09-21T09:00:00Z" }).healthy, false, "a failed try is unhealthy at once");
});

test("the backup is tried four times a day and exports only when the newest is 20 hours old", async () => {
  const workflow = await readFile(new URL("../.github/workflows/database-backup.yml", import.meta.url), "utf8");
  assert.match(workflow, /cron: "17 9,15,21,3 \* \* \*"/);
  assert.match(workflow, /-lt \$\(\( 20 \* 3600 \)\)/);
  assert.match(workflow, /if: needs\.due\.outputs\.backup == 'true'/);
  assert.match(workflow, /name: pickem-production-backup\n/, "one fixed name, so the newest is one lookup");
});

// The route itself (the backup workflow it reads, 200/503, an opaque answer, the token fallback) runs for real in
// backup-health-route.test.mjs.
test("free backup monitoring needs no paid push heartbeat", async () => {
  const workflow = await readFile(new URL("../.github/workflows/database-backup.yml", import.meta.url), "utf8");
  assert.doesNotMatch(workflow, /UPTIMEROBOT_BACKUP_HEARTBEAT_URL/);
});
