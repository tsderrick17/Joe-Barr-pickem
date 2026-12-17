import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { checksVerdict, VISUAL_SHARDS, withCommitRuns } from "../scripts/logo-refresh-merge.mjs";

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
  // Without the owner's token a pull request opened by the workflow starts no checks itself: both required ones are started by name.
  assert.match(workflow, /if \[ "\$OWN_TOKEN" != "true" \]; then\s*\n\s*gh workflow run quality\.yml --ref "\$BRANCH"/);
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

// Owner, 2026-12-16: "fully automatic". Only a person's token gets pull request checks that count toward main's rule (checks started by
// name never do), so the pushes, the pull request and the merge use LOGO_REFRESH_TOKEN when it works, and the workflow's token otherwise.
test("the refresh pushes, opens and merges with the owner's token when it works, and says so when it does not", () => {
  assert.match(workflow, /LOGO_TOKEN: \$\{\{ secrets\.LOGO_REFRESH_TOKEN \}\}[\s\S]*?GH_TOKEN="\$LOGO_TOKEN" gh api "repos\/\$GITHUB_REPOSITORY"/, "the token is tried before it is trusted");
  assert.equal((workflow.match(/persist-credentials: false/g) ?? []).length, 3, "neither checkout leaves the workflow's own token in charge of git push");
  const chosen = /secrets\.LOGO_REFRESH_TOKEN \|\| github\.token/g;
  assert.equal((workflow.match(chosen) ?? []).length, 4, "the logo push, the baselines push, the pull request and the merge");
  assert.match(workflow, /PUSH_TOKEN: \$\{\{ steps\.token\.outputs\.usable == 'true' && secrets\.LOGO_REFRESH_TOKEN \|\| github\.token \}\}/);
  assert.match(workflow, /git remote set-url origin "https:\/\/x-access-token:\$\{PUSH_TOKEN\}@github\.com/);
  assert.match(workflow, /OWN_TOKEN: \$\{\{ needs\.refresh\.outputs\.token \}\}[\s\S]*node scripts\/logo-refresh-merge\.mjs/);
  // A change to the refresh tries the token on its own pull request without changing anything.
  assert.match(workflow, /name: Try the owner's token[\s\S]*?push --dry-run[\s\S]*?-X PATCH "repos\/\$GITHUB_REPOSITORY\/pulls\/\$PR" -f state=open/);
  const merge = readFileSync(new URL("../scripts/logo-refresh-merge.mjs", import.meta.url), "utf8");
  assert.match(merge, /if \(!ownToken\) return leave\(url, "every check passed, but the LOGO_REFRESH_TOKEN secret is missing or expired/);
});

test("checks started by name are read from the commit, and the pull request's own checks win over them", () => {
  const rollup = [{ name: "verify", status: "COMPLETED", conclusion: "SUCCESS" }];
  const runs = [
    { name: "verify", status: "completed", conclusion: "failure", started_at: "2026-12-16T10:00:00Z" },
    { name: "database-lifecycle", status: "completed", conclusion: "success", started_at: "2026-12-16T10:00:00Z" },
    { name: "visual (1/8)", status: "completed", conclusion: "failure", started_at: "2026-12-16T10:00:00Z" },
    { name: "visual (1/8)", status: "completed", conclusion: "success", started_at: "2026-12-16T11:00:00Z" },
  ];
  assert.deepEqual(withCommitRuns(rollup, runs), [
    { name: "verify", status: "COMPLETED", conclusion: "SUCCESS" },
    { name: "database-lifecycle", status: "COMPLETED", conclusion: "SUCCESS" },
    { name: "visual (1/8)", status: "COMPLETED", conclusion: "SUCCESS" },
  ]);
  assert.deepEqual(withCommitRuns([], []), []);
});

test("every saved bowl logo (except LA's poster and the playoff's two) has a Wikipedia article to refresh from", async () => {
  const { BOWL_ARTICLES } = await import("../scripts/bowl-logo-articles.mjs");
  for (const file of readdirSync(new URL("../assets/bowl-logos/", import.meta.url))) {
    const name = file.replace(/\.\w+$/, "");
    if (["la", "cfp", "championship"].includes(name)) continue;
    assert.ok(BOWL_ARTICLES[name], `${name} has an article`);
  }
});
