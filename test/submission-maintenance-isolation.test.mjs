import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// The picks and Survivor routes never loading the pool-wide upkeep jobs is checked on their import graphs in dashboard-bundle.test.mjs.

test("database replacements void only the submitter's disrupted receipts atomically", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20260916010000_decouple_player_saves_from_global_maintenance.sql", import.meta.url), "utf8");

  assert.match(migration, /p\.player_id = target_player_id/);
  assert.match(migration, /p\.survivor_entry_id = target_survivor_entry_id/);
  assert.match(migration, /g\.status in \('postponed', 'cancelled', 'no_contest'\)/);
  assert.match(migration, /perform public\.replace_unlocked_picks\(/);
  assert.match(migration, /perform public\.replace_unlocked_survivor_pick\(/);
});
