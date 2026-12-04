import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// No season year is hardcoded in the Bowl Pool: the Commissioner's schedule read, run for real against a scripted
// database, defaults to the season on the calendar (the Bowl season belongs to the year it started, so January is still
// last year's), and the season label follows the year it is given.
const fixture = globalThis.bowlScheduleRoute = { database: null };
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/supabase-admin") return shim("export const supabaseAdmin = new Proxy({}, { get: (_, name) => (...args) => globalThis.bowlScheduleRoute.database[name](...args) });");
    if (specifier === "@/lib/require-commissioner") return shim("export const commissionerAccess = async () => ({ ok: true, player: { id: 'c1', is_commissioner: true } });");
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const { GET } = await import("../src/app/api/admin/bowl-pool/schedule/route.ts");
const { NextRequest } = await import("next/server.js");
const { bowlSeasonLabel } = await import("../src/lib/bowl-pennant.js");

async function yearRead(now, query = "") {
  fixture.database = recordingDatabase((table) => ({ data: table === "bowl_pool_seasons" ? null : [], error: null }));
  mock.timers.enable({ apis: ["Date"], now: new Date(now) });
  try {
    await GET(new NextRequest(`http://localhost/api/admin/bowl-pool/schedule${query}`));
  } finally { mock.timers.reset(); }
  const season = fixture.database.queries.find((entry) => entry.table === "bowl_pool_seasons");
  return season.calls.find(([name, args]) => name === "eq" && args[0] === "season_year")[1][1];
}

test("the schedule read defaults to the season on the calendar, never a fixed year", async () => {
  assert.equal(await yearRead("2026-12-04T15:00:00Z"), 2026);
  assert.equal(await yearRead("2027-01-05T15:00:00Z"), 2026, "the bowls in January belong to the season that started in August");
  assert.equal(await yearRead("2031-12-10T15:00:00Z"), 2031);
  assert.equal(await yearRead("2026-12-04T15:00:00Z", "?seasonYear=2025"), 2025, "a year asked for is used");
});

test("the Bowl season label follows the year it is given", () => {
  assert.equal(bowlSeasonLabel(2026), "2026-27");
  assert.equal(bowlSeasonLabel(2099), "2099-00");
  assert.equal(bowlSeasonLabel(2031), "2031-32");
});
