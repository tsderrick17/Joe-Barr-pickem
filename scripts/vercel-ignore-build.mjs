// Vercel "Ignored Build Step": exit 1 to build, exit 0 to skip.
// Every deployment stores its function bundles against the Hobby plan's
// Functions Storage, and each pushed branch used to add a preview. Only the
// production branch, and branches named preview/..., are built now. Since 2026-12-12 vercel.json's git.deploymentEnabled also keeps
// every other branch from starting a deployment at all: the skipped ones still counted against the Hobby plan's 100 deployments a day
// (every push, baselines and Run checks commits included), and the limit stopped production deploys twice in one day.
//
// Since 2026-12-15 a change to main that touches nothing the site is built from (only tests, screenshot baselines, documentation or GitHub
// workflows: 27 of 331 merges in the month before) is not deployed either. A new deployment adds to Functions Storage, and it makes every
// phone with the app open load the page afresh on its next tap, for no change a player could see. The comparison is with the last commit
// Vercel deployed (VERCEL_GIT_PREVIOUS_SHA), so a skipped change is carried by the next real one. If that commit is not in Vercel's
// shallow clone, or git cannot answer, it builds.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

// Paths that never reach the deployed site.
const NOT_IN_THE_SITE = /^(test\/|docs\/|\.github\/|[^/]+\.md$)/;

/** @param {string[]} files */
export function onlyOutsideTheSite(files) {
  return files.length > 0 && files.every((file) => NOT_IN_THE_SITE.test(file) && !file.split("/").includes(".."));
}

/**
 * @param {{ env: Record<string, string | undefined>, changedFiles?: (from: string, to: string) => string[] | null }} input
 * @returns {{ build: boolean, reason: string }}
 */
export function decide({ env, changedFiles = gitChangedFiles }) {
  const branch = env.VERCEL_GIT_COMMIT_REF ?? "";
  const production = branch === "main" || env.VERCEL_ENV === "production";
  if (!production && !branch.startsWith("preview/")) return { build: false, reason: `Skipping the preview build for ${branch}.` };
  if (production && env.VERCEL_GIT_PREVIOUS_SHA && env.VERCEL_GIT_COMMIT_SHA) {
    const files = changedFiles(env.VERCEL_GIT_PREVIOUS_SHA, env.VERCEL_GIT_COMMIT_SHA);
    if (files && onlyOutsideTheSite(files)) {
      return { build: false, reason: `Skipping: since the last deployment only tests, documentation or workflows changed (${files.length} files).` };
    }
  }
  return { build: true, reason: `Building ${branch || "production"}.` };
}

/**
 * @param {string} from
 * @param {string} to
 * @returns {string[] | null}
 */
function gitChangedFiles(from, to) {
  try {
    return execFileSync("git", ["diff", "--name-only", from, to], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n").filter(Boolean);
  } catch {
    return null;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { build, reason } = decide({ env: process.env });
  console.log(reason);
  process.exit(build ? 1 : 0);
}
