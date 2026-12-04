import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

let authAttempts = 0;
let profileAttempts = 0;
let transientAuth = false;
let transientProfile = false;
let selectedColumns = [];
let profileRow = { id: "player-1", active: true, is_commissioner: false };
globalThis.activePlayerAuthFixture = () => ({
  auth: {
    async getClaims() {
      authAttempts += 1;
      if (transientAuth && authAttempts === 1) return { data: null, error: { status: 503 } };
      return { data: { claims: { sub: "auth-1" } }, error: null };
    },
  },
});
globalThis.activePlayerDatabaseFixture = {
  from(table) {
    assert.equal(table, "players");
    return {
      select(columns) { selectedColumns.push(columns); return this; },
      eq() { return this; },
      async maybeSingle() {
        profileAttempts += 1;
        if (transientProfile && profileAttempts === 1) return { data: null, error: { status: 503 } };
        return { data: profileRow, error: null };
      },
    };
  },
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@supabase/supabase-js") return {
      url: "data:text/javascript,export const createClient = globalThis.activePlayerAuthFixture;",
      shortCircuit: true,
    };
    if (specifier === "@/lib/supabase-admin") return {
      url: "data:text/javascript,export const supabaseAdmin = globalThis.activePlayerDatabaseFixture;",
      shortCircuit: true,
    };
    return nextResolve(specifier, context);
  },
});

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
process.env.SUPABASE_SECRET_KEY = "fixture-server-key";
const { authenticateActivePlayer } = await import("../src/lib/authenticate-active-player.ts");
const { commissionerAccess } = await import("../src/lib/require-commissioner.ts");
const request = () => new Request("http://localhost/api/picks", { headers: { authorization: "Bearer fixture-token" } });

test("request-scoped access retries only transient token and profile reads", async () => {
  transientAuth = true;
  assert.deepEqual(await authenticateActivePlayer(request()), {
    ok: true,
    player: { id: "player-1", active: true, is_commissioner: false },
  });
  assert.equal(authAttempts, 2);
  assert.equal(profileAttempts, 1);

  authAttempts = 0;
  profileAttempts = 0;
  transientAuth = false;
  transientProfile = true;
  assert.equal((await authenticateActivePlayer(request())).ok, true);
  assert.equal(authAttempts, 1);
  assert.equal(profileAttempts, 2);
});

test("home access reads display preferences in the same verified profile lookup", async () => {
  transientProfile = false;
  selectedColumns = [];
  const result = await authenticateActivePlayer(request(), { profile: "home" });
  assert.equal(result.ok, true);
  assert.equal(selectedColumns.length, 1);
  assert.match(selectedColumns[0], /show_survivor_standings/);
  assert.match(selectedColumns[0], /hide_survivor_eliminated_rows/);
  assert.match(selectedColumns[0], /active/);
});

test("the Commissioner gate is the same checked sign-in: it rides out a passing profile-read failure, and turns away an ordinary player", async () => {
  authAttempts = 0;
  profileAttempts = 0;
  transientAuth = false;
  transientProfile = true;
  selectedColumns = [];
  profileRow = { id: "player-1", first_name: "Ann", active: true, is_commissioner: false };
  const ordinary = await commissionerAccess(request());
  assert.equal(ordinary.ok, false);
  assert.equal(ordinary.status, 403);
  assert.equal(profileAttempts, 2, "the profile read was tried again");
  assert.match(selectedColumns[0], /first_name/, "the Commissioner pages get the name");

  transientProfile = false;
  profileRow = { id: "player-1", first_name: "Ann", active: true, is_commissioner: true };
  assert.deepEqual(await commissionerAccess(request()), { ok: true, player: profileRow });
  profileRow = { id: "player-1", active: true, is_commissioner: false };
});
