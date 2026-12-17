import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { backupProblems, copyRowCounts, KEPT_TABLES, REQUIRED_TABLES, shrinkProblems } from "../scripts/backup-verify.mjs";

// The weekly backup's own check: a dump with no data must fail it, and a restore that came back short must fail it.
const DUMP = [
  "SET session_replication_role = replica;",
  'COPY "public"."players" ("id", "first_name") FROM stdin;',
  "p1\tGary", "p2\tTyler\\nwith a line break", "p3\tRick",
  "\\.",
  "COPY public.seasons (id) FROM stdin;",
  "s1",
  "\\.",
  'COPY "public"."picks" ("id") FROM stdin;',
  "\\.",
  "SELECT pg_catalog.setval('public.some_seq', 5, true);",
].join("\n");

test("rows are counted per table, with or without quoted names, empty tables counted as zero, and statements outside COPY blocks ignored", () => {
  assert.deepEqual([...copyRowCounts(DUMP)], [["public.players", 3], ["public.seasons", 1], ["public.picks", 0]]);
  assert.deepEqual([...copyRowCounts("")], []);
  assert.deepEqual([...copyRowCounts('COPY "auth"."users" ("id") FROM stdin;\nu1\nu2\n\\.\n')], [["auth.users", 2]]);
});

test("a schema-only dump (what the backup used to be) fails: the tables that must have rows have none", () => {
  const problems = backupProblems({ expected: copyRowCounts(""), restored: new Map() });
  assert.deepEqual(problems.map((problem) => problem.split(":")[0]), REQUIRED_TABLES);
  assert.match(problems[0], /the backup holds no rows/);
});

test("a restore that came back short, or missing a table, is named; a matching restore passes", () => {
  const all = (rows) => new Map(REQUIRED_TABLES.map((table) => [table, rows]));
  assert.deepEqual(backupProblems({ expected: all(5), restored: all(5) }), []);
  const short = all(5); short.set("public.picks", 4); short.delete("auth.users");
  assert.deepEqual(backupProblems({ expected: all(5), restored: short }), [
    "public.picks: the backup has 5 rows, the restored copy has 4",
    "auth.users: the backup has 5 rows, the restored copy has none",
  ]);
  const extra = all(5); extra.set("public.pin_login_attempts", 0);
  assert.deepEqual(backupProblems({ expected: extra, restored: all(5) }), ["public.pin_login_attempts: the backup has 0 rows, the restored copy has none"], "an empty table that did not come back is still named");
});

// Competition parity audit (2026-12-17): every competition's core must be in the backup, and a kept table that shrinks sharply from one
// backup to the next fails the run after the backup is saved.
test("Survivor and the Bowl Pool are part of what every real backup must hold", async () => {
  for (const table of ["public.survivor_entries", "public.survivor_picks", "public.bowl_pool_seasons", "public.bowl_pool_games", "public.bowl_pool_entries", "public.bowl_pool_picks"]) {
    assert.ok(REQUIRED_TABLES.includes(table), `${table} must hold rows`);
    assert.ok(KEPT_TABLES.includes(table), `${table} is watched for shrinking`);
  }
});

test("a kept table that lost a quarter of its rows, or all of them, is named; small changes and new tables pass", () => {
  const previous = { "public.picks": 310, "public.bowl_pool_picks": 126, "public.players": 11, "public.bowl_pool_seasons": 1, "public.pool_championships": 3, "public.bowl_pool_championships": 0 };
  const now = new Map([["public.picks", 300], ["public.bowl_pool_picks", 90], ["public.players", 11], ["public.bowl_pool_seasons", 0], ["public.pool_championships", 2], ["public.bowl_pool_championships", 1]]);
  assert.deepEqual(shrinkProblems({ previous, current: now }), [
    "public.bowl_pool_seasons: 1 rows in the previous backup, 0 now",
    "public.bowl_pool_picks: 126 rows in the previous backup, 90 now",
  ]);
  assert.deepEqual(shrinkProblems({ previous: null, current: now }), [], "the first backup has nothing to compare with");
  assert.deepEqual(shrinkProblems({ previous: { "public.picks": 310 }, current: new Map([["public.picks", 233]]) }), [], "exactly three quarters still passes");
});

test("the backup workflow saves the backup before it fails on a sharp shrink, and keeps the counts for the next run", async () => {
  const workflow = await readFile(new URL("../.github/workflows/database-backup.yml", import.meta.url), "utf8");
  const order = ["Read the previous backup's row counts", "node scripts/backup-verify.mjs restore previous-counts/row-counts.json", "name: pickem-production-backup", "name: pickem-backup-row-counts", "Fail when a kept table shrank sharply"];
  const positions = order.map((step) => workflow.indexOf(step));
  assert.ok(positions.every((position) => position > 0), `every step is there: ${positions}`);
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, "in this order");
  assert.match(workflow, /path: restore\/row-counts\.json/, "only the counts file is uploaded unencrypted, never the restored data");
});
