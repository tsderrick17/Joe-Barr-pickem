import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

// Automation audit 2026-12-06, item 5: on Vercel Hobby a function is stopped at 300 seconds. Every route that runs a leased automation job says
// so (maxDuration = 300), and every job's own deadline is shorter, so a slow run stops itself and records it instead of being cut off part way.
const root = path.resolve(import.meta.dirname, "..");
const routes = [];
const walk = (dir) => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const full = path.join(dir, entry.name); if (entry.isDirectory()) walk(full); else if (entry.name === "route.ts") routes.push(full); } };
walk(path.join(root, "src/app/api"));

test("every route that runs a leased automation job allows Vercel's 300 seconds", () => {
  const leased = routes.filter((file) => fs.readFileSync(file, "utf8").includes("runWithAutomationLease("));
  assert.ok(leased.length >= 13, `found ${leased.length}`);
  for (const file of leased) assert.match(fs.readFileSync(file, "utf8"), /^export const maxDuration = 300;$/m, path.relative(root, file));
});

test("every job's own deadline ends inside 300 seconds, and its lease outlives the deadline", () => {
  const source = fs.readFileSync(path.join(root, "src/lib/automation-execution-lease.ts"), "utf8");
  const jobs = [...source.matchAll(/^\s+(\w+): \{ leaseSeconds: (\d+), timeoutSeconds: (\d+),/gm)].map(([, job, lease, timeout]) => ({ job, lease: Number(lease), timeout: Number(timeout) }));
  assert.equal(jobs.length, 8);
  for (const { job, lease, timeout } of jobs) {
    assert.ok(timeout < 300, `${job} deadline ${timeout}s`);
    assert.ok(lease > timeout && lease <= 300, `${job} lease ${lease}s`);
  }
});
