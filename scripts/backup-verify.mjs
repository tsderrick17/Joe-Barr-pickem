// Proves a daily backup holds real data. It counts the rows in the dump's COPY blocks, counts the same tables in the disposable database the dump was
// restored into, and fails when a table came back with a different number of rows or when a table that must have rows has none.
// It also compares the tables kept for good with the previous backup's counts and lists any that shrank sharply (competition parity audit,
// 2026-12-17): those are written to shrank.txt for the workflow's last step, which fails the run only after this backup is saved.
// Usage (in the backup workflow): node scripts/backup-verify.mjs <folder with data.sql> [previous row-counts.json]
//   (psql settings come from PGHOST, PGUSER, PGPASSWORD, PGDATABASE); writes <folder>/row-counts.json and <folder>/shrank.txt.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Tables that must hold rows in any real backup: a dump that carries none of them is an empty shell, whatever else it says. */
/** Every competition's core, Survivor and the Bowl Pool included (competition parity audit, 2026-12-17). */
export const REQUIRED_TABLES = [
  "public.players", "public.seasons", "public.games", "public.scoring_periods", "public.teams", "public.picks", "auth.users",
  "public.survivor_entries", "public.survivor_picks",
  "public.bowl_pool_seasons", "public.bowl_pool_games", "public.bowl_pool_teams", "public.bowl_pool_entries", "public.bowl_pool_picks",
];

/** Tables whose rows are kept for good (docs/operations/accounts-and-keys.md): a sharp drop from one backup to the next means rows were lost. */
export const KEPT_TABLES = [
  ...REQUIRED_TABLES, "public.game_lines", "public.pool_championships",
  "public.bowl_pool_game_lines", "public.bowl_pool_game_results", "public.bowl_pool_pick_history", "public.bowl_pool_championships",
];

/** A kept table holding under three quarters of the rows it had in the previous backup has shrunk sharply (small edits stay well inside). */
const SHRINK_FLOOR = 0.75;

/**
 * Kept tables that shrank sharply since the previous backup, in plain words; empty when none did or there is no previous backup.
 * @param {{ previous: Record<string, number> | null, current: Map<string, number>, kept?: string[] }} counts
 * @returns {string[]}
 */
export function shrinkProblems({ previous, current, kept = KEPT_TABLES }) {
  if (!previous) return [];
  const problems = [];
  for (const table of kept) {
    const before = previous[table];
    if (!(typeof before === "number" && before > 0)) continue;
    const now = current.get(table) ?? 0;
    if (now === 0 || (before >= 4 && now < before * SHRINK_FLOOR)) problems.push(`${table}: ${before} rows in the previous backup, ${now} now`);
  }
  return problems;
}

const COPY_HEADER = /^COPY "?([a-z_][a-z0-9_]*)"?\."?([a-z_][a-z0-9_]*)"? /;

/**
 * Rows per table in a pg_dump `--use-copy` data dump: each `COPY schema.table (...) FROM stdin;` block runs to a line that is only `\.`, one row per line
 * (COPY escapes line breaks inside values, so a row is never split).
 * @param {string} sql
 * @returns {Map<string, number>} "schema.table" to row count
 */
export function copyRowCounts(sql) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  let current = null;
  for (const line of sql.split("\n")) {
    if (current === null) {
      const header = COPY_HEADER.exec(line);
      if (header) { current = `${header[1]}.${header[2]}`; counts.set(current, (counts.get(current) ?? 0)); }
    } else if (line === "\\.") current = null;
    else counts.set(current, (counts.get(current) ?? 0) + 1);
  }
  return counts;
}

/**
 * What is wrong with a restore, in plain words; empty when it is sound.
 * @param {{ expected: Map<string, number>, restored: Map<string, number>, required?: string[] }} counts
 * @returns {string[]}
 */
export function backupProblems({ expected, restored, required = REQUIRED_TABLES }) {
  const problems = [];
  for (const table of required) {
    if (!(expected.get(table) > 0)) problems.push(`${table}: the backup holds no rows`);
  }
  for (const [table, count] of expected) {
    const back = restored.get(table);
    if (back !== count) problems.push(`${table}: the backup has ${count} rows, the restored copy has ${back ?? "none"}`);
  }
  return problems;
}

/** @param {string} table "schema.table", already checked to be plain names */
function restoredCount(table) {
  const [schema, name] = table.split(".");
  const out = execFileSync("psql", ["--tuples-only", "--no-align", "--command", `select count(*) from "${schema}"."${name}";`], { encoding: "utf8" });
  return Number(out.trim());
}

function main(folder, previousFile) {
  const expected = new Map();
  for (const [table, count] of copyRowCounts(readFileSync(join(folder, "data.sql"), "utf8"))) expected.set(table, count);
  const restored = new Map([...expected.keys()].map((table) => [table, restoredCount(table)]));
  for (const [table, count] of [...expected].sort(([a], [b]) => a.localeCompare(b))) console.log(`${table.padEnd(44)} backup ${String(count).padStart(8)}   restored ${String(restored.get(table)).padStart(8)}`);
  const problems = backupProblems({ expected, restored });
  if (problems.length) {
    for (const problem of problems) console.error(`BACKUP PROBLEM: ${problem}`);
    process.exit(1);
  }
  console.log(`Backup check passed: ${expected.size} tables restored with matching row counts.`);

  // Only the kept tables' counts, which this public log prints anyway.
  writeFileSync(join(folder, "row-counts.json"), JSON.stringify(Object.fromEntries(KEPT_TABLES.map((table) => [table, expected.get(table) ?? 0])), null, 2));
  const previous = previousFile && existsSync(previousFile) ? JSON.parse(readFileSync(previousFile, "utf8")) : null;
  if (!previous) console.log("No previous backup counts to compare with.");
  const shrank = shrinkProblems({ previous, current: expected });
  writeFileSync(join(folder, "shrank.txt"), shrank.join("\n"));
  for (const problem of shrank) console.error(`SHRANK SHARPLY: ${problem}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2] ?? ".", process.argv[3]);
