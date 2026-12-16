import { spawnSync } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";

function run(script) {
  const result = spawnSync(npm, ["run", script], {
    env: process.env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// This is deliberately a read-only orchestration command for production, and
// a write/cleanup exercise only when all isolated-test credentials are present.
// On a pull request the unit tests already have their own check (quality.yml `unit-tests`), so the database check runs only the tests that
// need the database (test/integration) instead of the whole suite again: about a minute less on the slowest check, and on the shared test
// database every pull request waits its turn for (checks audit, 2026-12-16). Run by hand or monthly, the drill still runs everything.
run(process.env.PICKEM_DRILL_DATABASE_ONLY === "true" ? "test:database" : "test:all");

const isolated = process.env.PICKEM_E2E_ENABLED === "true"
  && process.env.PICKEM_TEST_DATABASE_CONFIRMATION === "isolated"
  && Boolean(process.env.PICKEM_TEST_SUPABASE_URL)
  && Boolean(process.env.PICKEM_TEST_SUPABASE_SERVICE_ROLE_KEY)
  && Boolean(process.env.PICKEM_TEST_SUPABASE_PUBLISHABLE_KEY);

if (!isolated) {
  console.log("\nSeason drill: logic and database safeguards passed. Browser player-flow checks are safely waiting for the isolated test project.");
  process.exit(0);
}

run("test:e2e");
console.log("\nSeason drill: logic, database safeguards, and isolated browser player flows passed.");
