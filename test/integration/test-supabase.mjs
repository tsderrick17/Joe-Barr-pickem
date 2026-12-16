import { createClient } from "@supabase/supabase-js";

const productionMarkers = [
  "qtuycmgjiizrahfchsxe",
  "pickemjb.vercel.app",
  "pickem-tsderrick.vercel.app",
];

export function isolatedTestConfig() {
  const url = process.env.PICKEM_TEST_SUPABASE_URL;
  const serviceRoleKey = process.env.PICKEM_TEST_SUPABASE_SERVICE_ROLE_KEY;
  const publishableKey = process.env.PICKEM_TEST_SUPABASE_PUBLISHABLE_KEY;
  const confirmation = process.env.PICKEM_TEST_DATABASE_CONFIRMATION;

  if (!url || !serviceRoleKey || !publishableKey || confirmation !== "isolated") {
    return null;
  }

  if (productionMarkers.some((marker) => url.includes(marker))) {
    throw new Error("Refusing to run integration tests against production.");
  }

  return { url, serviceRoleKey, publishableKey };
}

export function createIsolatedClients(config) {
  return {
    admin: createClient(config.url, config.serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    }),
    publicClient: createClient(config.url, config.publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    }),
  };
}

/**
 * Insert test teams whose codes end in a random two-character `code` from `build(code)`, drawing it again if a code is taken. A run that
 * fails before its clean-up leaves its teams behind, and with 1,296 endings a later run met one of them now and then (teams_abbreviation_key,
 * e.g. "P00po" twice in December 2026). Returns the insert's own `{ data, error }` with the new teams' ids.
 * @param {import("@supabase/supabase-js").SupabaseClient} admin
 * @param {(code: string) => Record<string, unknown>[]} build
 */
export async function insertTestTeams(admin, build) {
  for (let attempt = 0; ; attempt += 1) {
    const code = Math.random().toString(36).slice(2, 4).padEnd(2, "0");
    const result = await admin.from("teams").insert(build(code)).select("id");
    if (result.error?.code !== "23505" || !/abbreviation/.test(result.error.message) || attempt >= 9) return result;
  }
}

export function testToken() {
  return `integration-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * A season year in [from, from + span) that no season (or Bowl Pool season) in the test database already has, nor its neighbours in
 * `alsoFree` (e.g. [-1] when the year before is created too). Picking at random alone collided now and then with a row an earlier run left
 * behind (seasons_year_key); integration files run one at a time, so a year read free here is still free when the test inserts it.
 * `db` is a pg client (inside or outside a transaction) or the service-role Supabase client.
 */
export async function freshYear(db, from, span, { table = "seasons", alsoFree = [] } = {}) {
  const column = table === "bowl_pool_seasons" ? "season_year" : "year";
  const low = from + Math.min(0, ...alsoFree), high = from + span + Math.max(0, ...alsoFree);
  let years;
  if (typeof db.query === "function") {
    years = (await db.query(`select ${column} as year from public.${table} where ${column} >= $1 and ${column} < $2`, [low, high])).rows.map((row) => row.year);
  } else {
    const { data, error } = await db.from(table).select(column).gte(column, low).lt(column, high);
    if (error) throw new Error(`The used ${table} years could not be read: ${error.message}`);
    years = (data ?? []).map((row) => row[column]);
  }
  const used = new Set(years.map(Number));
  const free = [];
  for (let year = from; year < from + span; year += 1) if (![0, ...alsoFree].some((offset) => used.has(year + offset))) free.push(year);
  if (!free.length) throw new Error(`Every ${table} year from ${from} to ${from + span - 1} is taken in the test database; clear old test seasons.`);
  return free[Math.floor(Math.random() * free.length)];
}
