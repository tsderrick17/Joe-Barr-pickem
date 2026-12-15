import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { checksVerdict, VISUAL_SHARDS } from "../scripts/logo-refresh-merge.mjs";

const workflow = readFileSync(new URL("../.github/workflows/logo-refresh.yml", import.meta.url), "utf8");

test("the logo refresh wakes every day of its windows, runs once a year, and never pushes to main itself (audit items 1, 2)", () => {
  // Bowl: Nov 30 - Dec 13; NFL: Jul 28 - Aug 10. scripts/logo-refresh-window.mjs says which is due in Eastern time.
  for (const cron of ["0 14 30 11 *", "0 14 1-13 12 *", "0 14 28-31 7 *", "0 14 1-10 8 *"]) assert.ok(workflow.includes(`- cron: "${cron}"`), cron);
  assert.match(workflow, /node scripts\/logo-refresh-window\.mjs/);
  assert.match(workflow, /git\/ref\/tags\/logo-refresh-\$kind-\$year/, "a finished refresh's tag stops the rest of the window");
  assert.match(workflow, /git push origin "refs\/tags\/\$TAG"/);
  // The baselines job runs in the Playwright container, whose sh has no pipefail.
  assert.match(workflow, /baselines:[\s\S]*?defaults:\s*\n\s*run:\s*\n\s*shell: bash/);
  assert.doesNotMatch(workflow, /git push origin main|gh pr merge/, "only the merge script merges, and only through the pull request");
});

test("new logos arrive as a pull request ready for Merge: baselines recorded on the branch, and its required checks started (autopilot 6)", () => {
  const quality = readFileSync(new URL("../.github/workflows/quality.yml", import.meta.url), "utf8");
  assert.match(workflow, /pull-requests: write/);
  assert.match(workflow, /npm run test:visual -- -u/);
  assert.match(workflow, /gh pr create --base main --head "\$BRANCH"/);
  // A pull request opened by a workflow starts no checks itself: both required ones are started by name.
  assert.match(workflow, /gh workflow run quality\.yml --ref "\$BRANCH"/);
  assert.match(workflow, /gh workflow run isolated-integration\.yml --ref "\$BRANCH"/);
  assert.match(quality, /^  workflow_dispatch:/m);
  assert.match(workflow, /gh issue create --title "New \$\{KIND\} logos are ready to review"/, "an issue only if the pull request cannot be opened");
});

test("new logos merge themselves once every check has passed (owner, 2026-12-05), and wait for the Commissioner when one fails", () => {
  assert.match(workflow, /node scripts\/logo-refresh-merge\.mjs "\$\{\{ needs\.open-pr\.outputs\.url \}\}"/);
  const run = (name, conclusion = "SUCCESS", status = "COMPLETED") => ({ name, status, conclusion });
  // The merge waits for exactly as many screenshot shards as the check runs.
  const quality = readFileSync(new URL("../.github/workflows/quality.yml", import.meta.url), "utf8");
  const shards = quality.match(/^ {8}shard: \[([\d, ]+)\]/m)[1].split(",").length;
  assert.equal(VISUAL_SHARDS, shards);
  assert.match(quality, new RegExp(`--shard=\\$\\{\\{ matrix\\.shard \\}\\}/${shards}`));
  const visual = Array.from({ length: shards }, (_, i) => run(`visual (${i + 1}/${shards})`));
  const all = [run("verify"), run("database-lifecycle"), run("changes"), run("verify-production", "SKIPPED"), ...visual, { context: "Vercel", state: "SUCCESS" }];
  assert.equal(checksVerdict(all).verdict, "ready");
  assert.equal(checksVerdict([]).verdict, "wait", "no checks yet: they were only just started");
  assert.equal(checksVerdict(all.filter((check) => check.name !== "database-lifecycle")).verdict, "wait", "a required check not reported yet");
  assert.equal(checksVerdict([...all.slice(0, 4), ...visual.slice(1)]).verdict, "wait", "a visual shard not reported yet");
  assert.equal(checksVerdict([...all, run(`visual (2/${shards})`, null, "IN_PROGRESS")]).verdict, "wait");
  assert.equal(checksVerdict([...all, { context: "Vercel", state: "PENDING" }]).verdict, "wait");
  assert.deepEqual(checksVerdict([...all, run(`visual (3/${shards})`, "FAILURE")]), { verdict: "failed", why: `visual (3/${shards}): failure` });
  assert.equal(checksVerdict([...all, run("verify", "CANCELLED")]).verdict, "failed");
  assert.equal(checksVerdict([...all, { context: "Vercel", state: "ERROR" }]).verdict, "failed");
});

test("every saved bowl logo (except LA's poster and the playoff's two) has a Wikipedia article to refresh from", async () => {
  const { BOWL_ARTICLES } = await import("../scripts/bowl-logo-articles.mjs");
  for (const file of readdirSync(new URL("../assets/bowl-logos/", import.meta.url))) {
    const name = file.replace(/\.\w+$/, "");
    if (["la", "cfp", "championship"].includes(name)) continue;
    assert.ok(BOWL_ARTICLES[name], `${name} has an article`);
  }
});
