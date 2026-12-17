// The yearly logo refresh merges its own pull request (owner, 2026-12-05: "we can automatically refresh the logos each year without
// commish intervention"). It waits for the pull request's checks, and merges only when every one has passed, the two required ones
// (verify, database-lifecycle) and all eight visual shards included. A failed check, or no answer within the time allowed, leaves the
// pull request open for the Commissioner with a note saying why (and the run fails, so GitHub emails the owner).
// It works with the owner's token (LOGO_REFRESH_TOKEN, owner 2026-12-16): only then are the checks the pull request's own, the kind main's
// rule counts. Without it (OWN_TOKEN is not "true") the checks were started by name: they are read from the commit, and when they pass
// the pull request is left for the Commissioner's "Merge" with that reason.
//   node scripts/logo-refresh-merge.mjs <pull request url>
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const REQUIRED = ["verify", "database-lifecycle"];
export const VISUAL_SHARDS = 8;
const PASSED = new Set(["SUCCESS", "SKIPPED", "NEUTRAL"]);

/**
 * What a pull request's checks say: "ready" (all finished and passed), "failed" (one finished and did not pass), or "wait".
 * @param {Array<{ name?: string, context?: string, status?: string | null, conclusion?: string | null, state?: string | null }>} rollup
 * @returns {{ verdict: "ready" | "failed" | "wait", why: string }}
 */
export function checksVerdict(rollup) {
  const name = (check) => check.name ?? check.context ?? "";
  for (const check of rollup) {
    const outcome = check.state ?? (check.status === "COMPLETED" ? check.conclusion : null);
    if (outcome && outcome !== "PENDING" && outcome !== "EXPECTED" && !PASSED.has(outcome)) return { verdict: "failed", why: `${name(check)}: ${outcome.toLowerCase()}` };
  }
  const running = rollup.filter((check) => (check.state ? check.state === "PENDING" || check.state === "EXPECTED" : check.status !== "COMPLETED"));
  if (running.length) return { verdict: "wait", why: `${running.length} still running` };
  const missing = REQUIRED.filter((required) => !rollup.some((check) => name(check) === required));
  if (missing.length) return { verdict: "wait", why: `not started yet: ${missing.join(", ")}` };
  const visual = rollup.filter((check) => name(check).startsWith("visual")).length;
  if (visual < VISUAL_SHARDS) return { verdict: "wait", why: `${visual} of ${VISUAL_SHARDS} visual checks reported` };
  return { verdict: "ready", why: "every check passed" };
}

/** A logo whose difference from the saved one is above this is a redesign or a different picture, not a touch-up (scripts/refresh-logos.mjs measures 0-255; under 6 counts as the same). */
export const REDESIGN = 30;

/**
 * Why the pull request must wait for a person even if every check passes (automation audit 2026-12-06, item 3), or null.
 * @param {{ largest?: string, outside?: string }} facts LARGEST and OUTSIDE from the workflow
 */
export function needsAPerson({ largest = "", outside = "" }) {
  if (largest === "new") return "a logo is new (none was saved before), so a person should look at it";
  if (Number(largest) > REDESIGN) return `a logo changed a lot (difference ${largest}, over ${REDESIGN}): a redesign, or the wrong picture, needs a person's look`;
  if (Number(outside) > 0) return `${outside} picture${Number(outside) === 1 ? "" : "s"} of a screen with no Bowl logo changed too`;
  return null;
}

const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" }).trim();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The pull request's checks plus the check runs on its newest commit (checks started by name land only there), newest run per name.
 * @param {Array<{ name?: string, context?: string }>} rollup
 * @param {Array<{ name: string, status: string, conclusion: string | null, started_at?: string | null }>} commitRuns from the REST check-runs list
 */
export function withCommitRuns(rollup, commitRuns) {
  const named = new Set(rollup.map((check) => check.name ?? check.context));
  const newest = new Map();
  for (const run of commitRuns) {
    const seen = newest.get(run.name);
    if (!seen || (run.started_at ?? "") > (seen.started_at ?? "")) newest.set(run.name, run);
  }
  const extra = [...newest.values()].filter((run) => !named.has(run.name))
    .map((run) => ({ name: run.name, status: run.status.toUpperCase(), conclusion: run.conclusion ? run.conclusion.toUpperCase() : null }));
  return [...rollup, ...extra];
}

function readChecks(url) {
  const { statusCheckRollup, headRefOid } = JSON.parse(gh("pr", "view", url, "--json", "statusCheckRollup,headRefOid"));
  const repo = url.replace(/^https:\/\/github\.com\//, "").replace(/\/pull\/\d+$/, "");
  const runs = JSON.parse(gh("api", `repos/${repo}/commits/${headRefOid}/check-runs?per_page=100`, "--jq", ".check_runs")) ?? [];
  return withCommitRuns(statusCheckRollup ?? [], runs);
}

async function main(url) {
  const person = needsAPerson({ largest: process.env.LARGEST, outside: process.env.OUTSIDE });
  if (person) return leave(url, person);
  const ownToken = process.env.OWN_TOKEN === "true";
  const deadline = Date.now() + 80 * 60_000;
  let updates = 0;
  for (;;) {
    const rollup = readChecks(url);
    const { verdict, why } = checksVerdict(rollup);
    console.log(`${new Date().toISOString()} ${verdict}: ${why}`);
    if (verdict === "ready") {
      try {
        gh("pr", "merge", url, "--squash", "--delete-branch");
        console.log("Merged.");
        return;
      } catch (error) {
        // Without the owner's token the checks cannot count toward main's rule, whatever they say.
        if (!ownToken) return leave(url, "every check passed, but the LOGO_REFRESH_TOKEN secret is missing or expired, so GitHub does not count the checks toward main's rule");
        // main moved on since the branch was made: bring the branch up to date once (or twice), which starts its checks again, and wait.
        if (updates >= 2) return leave(url, `it could not be merged (${String(error.message).split("\n")[0]})`);
        updates += 1;
        gh("pr", "update-branch", url);
        await sleep(60_000);
        continue;
      }
    }
    if (verdict === "failed") return leave(url, `a check did not pass (${why})`);
    if (Date.now() > deadline) return leave(url, `its checks had not finished after 80 minutes (${why})`);
    await sleep(30_000);
  }
}

function leave(url, reason) {
  gh("pr", "comment", url, "--body", `Not merged automatically: ${reason}. The new logos wait here for the Commissioner's "Merge".`);
  console.error(`Left open: ${reason}`);
  process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main(process.argv[2]);
