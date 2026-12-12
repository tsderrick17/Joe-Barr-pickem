import "./helpers/typescript-renderer.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// Off-season mode (automation audit 2026-12-06, item 6; owner 2026-12-11).
const { mayBeOffSeason, OFF_SEASON_CDN_SECONDS, HEALTH_CDN_SECONDS } = await import("../src/lib/health-cache.ts");

test("only February to July (Eastern) can be the off-season, so the rest of the year never asks the database", () => {
  assert.equal(mayBeOffSeason(new Date("2027-01-31T12:00:00Z")), false);
  assert.equal(mayBeOffSeason(new Date("2027-02-01T05:00:00Z")), true, "midnight Feb 1 Eastern");
  assert.equal(mayBeOffSeason(new Date("2027-07-31T12:00:00Z")), true);
  assert.equal(mayBeOffSeason(new Date("2027-08-01T04:00:00Z")), false, "midnight Aug 1 Eastern");
  assert.equal(mayBeOffSeason(new Date("2026-12-11T12:00:00Z")), false);
});

test("off-season probe answers are kept 6 hours, longer than any in-season window", () => {
  assert.equal(OFF_SEASON_CDN_SECONDS, 6 * 3600);
  assert.ok(Object.values(HEALTH_CDN_SECONDS).every((seconds) => seconds <= OFF_SEASON_CDN_SECONDS));
});

test("the watchdog calls Vercel every 15 minutes in season and only on the hour in the off-season", () => {
  const sql = fs.readFileSync(new URL("../supabase/migrations/20261211010000_watchdog_hourly_off_season.sql", import.meta.url), "utf8");
  assert.match(sql, /cron\.schedule\('pickem-operations-watchdog-every-fifteen-minutes', '\*\/15 \* \* \* \*', watchdog_command\)/);
  assert.match(sql, /where public\.season_phase\(\) = 'in_season'\s+or extract\(minute from \(clock_timestamp\(\) at time zone 'UTC'\)\) < 5/);
  assert.match(sql, /\/api\/cron\/watchdog/, "the preflight's marker is still in the command");
});
