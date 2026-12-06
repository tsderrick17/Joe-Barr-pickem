import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { checksVerdict } from "../scripts/logo-refresh-merge.mjs";

const workflow = readFileSync(new URL("../.github/workflows/logo-refresh.yml", import.meta.url), "utf8");

test("the logo refresh runs on the Friday before Selection Sunday (bowls) and July 31 (NFL), and never pushes to main itself", () => {
  // Selection Sunday falls Dec 2-8, so its Friday falls Nov 30 - Dec 6; the job only acts on the Friday.
  assert.match(workflow, /- cron: "0 14 30 11 \*"/);
  assert.match(workflow, /- cron: "0 14 1-6 12 \*"/);
  assert.match(workflow, /- cron: "0 14 31 7 \*"/);
  assert.match(workflow, /date -u \+%u\)" = "5" \]; then kind=bowl/);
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
  const visual = [1, 2, 3, 4].map((shard) => run(`visual (${shard}/4)`));
  const all = [run("verify"), run("database-lifecycle"), run("changes"), run("verify-production", "SKIPPED"), ...visual, { context: "Vercel", state: "SUCCESS" }];
  assert.equal(checksVerdict(all).verdict, "ready");
  assert.equal(checksVerdict([]).verdict, "wait", "no checks yet: they were only just started");
  assert.equal(checksVerdict(all.filter((check) => check.name !== "database-lifecycle")).verdict, "wait", "a required check not reported yet");
  assert.equal(checksVerdict([...all.slice(0, 4), ...visual.slice(0, 3)]).verdict, "wait", "a visual shard not reported yet");
  assert.equal(checksVerdict([...all, run("visual (2/4)", null, "IN_PROGRESS")]).verdict, "wait");
  assert.equal(checksVerdict([...all, { context: "Vercel", state: "PENDING" }]).verdict, "wait");
  assert.deepEqual(checksVerdict([...all, run("visual (3/4)", "FAILURE")]), { verdict: "failed", why: "visual (3/4): failure" });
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
