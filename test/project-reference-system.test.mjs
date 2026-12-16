import assert from "node:assert/strict";
import { access, readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { readProjectReference } from "./helpers/project-reference.mjs";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const referenceFiles = [
  "AGENTS.md",
  "README.md",
  "docs/PROJECT_REFERENCE.md",
  "docs/SOP_INDEX.md",
  "docs/DECISION_LOG.md",
];

async function repositoryFile(relativePath) {
  return readFile(path.join(repositoryRoot, relativePath), "utf8");
}

function relativeMarkdownLinks(markdown) {
  return [...markdown.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)]
    .map((match) => match[1].trim().replace(/^<|>$/g, ""))
    .filter((target) => !/^(?:https?:|mailto:|#)/i.test(target))
    .map((target) => decodeURIComponent(target.split("#", 1)[0]));
}

test("the layered project reference is linked, local, and within the Codex instruction limit", async () => {
  const agentsPath = path.join(repositoryRoot, "AGENTS.md");
  const agentsStats = await stat(agentsPath);
  assert.ok(agentsStats.size < 32 * 1024, `AGENTS.md is ${agentsStats.size} bytes; keep it below 32 KiB`);

  const agents = await repositoryFile("AGENTS.md");
  for (const requiredReference of [
    "docs/PROJECT_REFERENCE.md",
    "docs/SOP_INDEX.md",
    "docs/DECISION_LOG.md",
    "docs/supabase-github-cutover.md",
  ]) {
    assert.match(agents, new RegExp(requiredReference.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  for (const relativeFile of referenceFiles) {
    const markdown = await repositoryFile(relativeFile);
    const containingDirectory = path.dirname(path.join(repositoryRoot, relativeFile));
    for (const target of relativeMarkdownLinks(markdown)) {
      await assert.doesNotReject(
        access(path.resolve(containingDirectory, target)),
        `${relativeFile} links to missing local target ${target}`,
      );
    }
  }
});

// The code behind each rule is run in its own test: the Tuesday 6:30 AM recap in weekly-recap-timing.test.mjs, the Wednesday 3 AM handoff in
// week-rollover.test.mjs, and a full season being required in full-schedule-provider.test.mjs. Here the reference is held to those rules and
// to the database's own.
test("durable lifecycle rules remain anchored to executable implementation", async () => {
  const reference = await readProjectReference(repositoryRoot);
  // The live schedule reconciliation (the old JS reconciler was never wired in).
  const reconciliation = await repositoryFile("supabase/migrations/20261002020000_adaptive_regular_season_length.sql");
  const playoffEligibility = await repositoryFile(
    "supabase/migrations/20260809008000_fix_full_season_playoff_eligibility_math.sql",
  );
  const migrationPolicy = await repositoryFile("docs/supabase-github-cutover.md");

  assert.match(reference, /Tuesday at 6:30 AM Eastern/);

  assert.match(reference, /Wednesday at 3:00 AM Eastern/);

  assert.match(reference, /every game and\s+week validates/);

  assert.match(reference, /omitted by the provider is reported but never deleted/);
  assert.match(reconciliation, /Schedule review required: the provider no longer matches the canonical game identity set/);
  assert.doesNotMatch(reconciliation, /delete from public.games/);

  assert.match(reference, /future pending picks are atomically changed to `void`/);
  assert.match(playoffEligibility, /set result = 'void'/);

  assert.match(reference, /new timestamped migrations/);
  assert.match(migrationPolicy, /every database change gets a timestamped migration/);
});

// Procedures audit, 2026-12-16: the log's own rule (archive past about 60 KB) had lapsed; it had grown to 113 KB over 12 days, and every
// change reads it. Past 60 KB this fails with what to do.
test("the current decision log stays short: past 60 KB its older entries move to docs/decisions", async () => {
  const { size } = await stat(path.join(repositoryRoot, "docs/DECISION_LOG.md"));
  assert.ok(size <= 60 * 1024, `docs/DECISION_LOG.md is ${Math.round(size / 1024)} KB: move every entry but the newest day or two into its half-month file under docs/decisions/ and update the table at the top (see the log's "Where older decisions are")`);
});
