import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";

function ignoreBuild(env) {
  return spawnSync(process.execPath, ["scripts/vercel-ignore-build.mjs"], { env: { PATH: process.env.PATH, ...env }, encoding: "utf8" });
}

test("only main, preview/ branches and production deployments are built", () => {
  assert.equal(ignoreBuild({ VERCEL_GIT_COMMIT_REF: "main" }).status, 1, "main builds");
  assert.equal(ignoreBuild({ VERCEL_GIT_COMMIT_REF: "preview/ticket" }).status, 1, "preview/ branches build");
  assert.equal(ignoreBuild({ VERCEL_GIT_COMMIT_REF: "fix-something", VERCEL_ENV: "production" }).status, 1, "production builds");
  assert.equal(ignoreBuild({ VERCEL_GIT_COMMIT_REF: "fix-something", VERCEL_ENV: "preview" }).status, 0, "other branches skip");
  assert.equal(ignoreBuild({}).status, 0, "no branch skips");
});

test("a change to main that touches only tests, baselines, documentation or workflows is not deployed; anything else is", async () => {
  const { decide } = await import("../scripts/vercel-ignore-build.mjs");
  const main = { VERCEL_GIT_COMMIT_REF: "main", VERCEL_ENV: "production", VERCEL_GIT_PREVIOUS_SHA: "a1", VERCEL_GIT_COMMIT_SHA: "b2" };
  const changed = (files) => () => files;
  assert.equal(decide({ env: main, changedFiles: changed(["test/house-rules.test.mjs", "docs/DECISION_LOG.md", ".github/workflows/quality.yml", "README.md",
    "test/visual/slate.visual.spec.ts-snapshots/how-folded-phone-390-linux.png"]) }).build, false, "tests, baselines, docs and workflows skip");
  for (const file of ["src/lib/email-artwork.tsx", "public/sw.js", "package.json", "next.config.ts", "vercel.json", "scripts/vercel-ignore-build.mjs",
    "supabase/migrations/x.sql", "docs/../src/x.ts", "instrumentation.ts"]) {
    assert.equal(decide({ env: main, changedFiles: changed(["docs/DECISION_LOG.md", file]) }).build, true, `${file} builds`);
  }
  assert.equal(decide({ env: main, changedFiles: () => null }).build, true, "git could not answer: build");
  assert.equal(decide({ env: main, changedFiles: changed([]) }).build, true, "no files listed: build");
  assert.equal(decide({ env: { ...main, VERCEL_GIT_PREVIOUS_SHA: "" }, changedFiles: changed(["docs/a.md"]) }).build, true, "no earlier deployment: build");
  assert.equal(decide({ env: { VERCEL_GIT_COMMIT_REF: "preview/x", VERCEL_GIT_PREVIOUS_SHA: "a1", VERCEL_GIT_COMMIT_SHA: "b2" }, changedFiles: changed(["docs/a.md"]) }).build, true,
    "a preview/ branch is built when asked for");
  // For real: a commit that is not in this checkout builds.
  assert.equal(ignoreBuild({ ...main, VERCEL_GIT_PREVIOUS_SHA: "0000000000000000000000000000000000000000" }).status, 1, "unknown commit builds");
});

test("vercel.json runs the ignored build step", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.equal(config.ignoreCommand, "node scripts/vercel-ignore-build.mjs");
});

test("functions run in Portland, next to the Supabase database in Oregon", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.deepEqual(config.regions, ["pdx1"]);
});

// The dashboards reading the watchdog status without loading the watchdog run, the reminder worker or the image renderer
// runs for real (the routes' whole import graph) in dashboard-bundle.test.mjs.
