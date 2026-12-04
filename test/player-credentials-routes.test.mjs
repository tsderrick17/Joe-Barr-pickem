import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { recordingDatabase } from "./helpers/recording-database.mjs";

// Every place that sets a player's sign-in password uses the hardened one, run for real: signing in with a PIN, the
// Commissioner adding a player, and the Commissioner's one-time hardening of existing accounts (whose receipt never
// carries a PIN). The sign-in route itself (fingerprints, cooldown, clearing failures) runs in pin-login-route.test.mjs.
const fixture = globalThis.credentialRoutes = { database: null, auth: [] };
registerHooks({
  resolve(specifier, context, nextResolve) {
    const shim = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
    if (specifier === "@/lib/supabase-admin") return shim("export const supabaseAdmin = new Proxy({}, { get: (_, name) => globalThis.credentialRoutes.database[name] });");
    if (specifier === "@/lib/require-commissioner") return shim("export const commissionerAccess = async () => ({ ok: true, player: { id: 'c1', is_commissioner: true } });");
    return nextResolve(specifier, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
const PEPPER = "fixture-pepper-".padEnd(40, "x");
process.env.PLAYER_AUTH_PEPPER = PEPPER;
const { derivePlayerAuthPassword, PLAYER_AUTH_CREDENTIAL_VERSION } = await import("../src/lib/player-auth-credential.js");
const { authenticatePlayerPin } = await import("../src/lib/player-pin-authentication.js");
const players = await import("../src/app/api/admin/players/route.ts");
const credentials = await import("../src/app/api/admin/security/player-credentials/route.ts");
const { NextRequest } = await import("next/server.js");

function database(respond) {
  fixture.auth = [];
  const record = (name, result) => (...args) => { fixture.auth.push([name, ...args]); return Promise.resolve(result(...args)); };
  fixture.database = Object.assign(recordingDatabase(respond), {
    auth: { admin: {
      createUser: record("createUser", () => ({ data: { user: { id: "auth-new" } }, error: null })),
      getUserById: record("getUserById", (id) => ({ data: { user: { id, app_metadata: { provider: "email" } } }, error: null })),
      updateUserById: record("updateUserById", () => ({ error: null })),
      deleteUser: record("deleteUser", () => ({ error: null })),
    } },
  });
  return fixture.database;
}
const post = (url, body) => new NextRequest(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const insertOn = (table) => fixture.database.queries.find((query) => query.table === table && query.calls.some(([name]) => name === "insert"))?.calls.find(([name]) => name === "insert")[1][0];

test("signing in with a PIN tries the hardened password once, and changes nothing on the account", async () => {
  const attempts = [];
  const { auth } = await authenticatePlayerPin({ pin: "4821", serverSecret: PEPPER, signIn: async (credential) => { attempts.push(credential); return { data: { session: null, user: null }, error: { message: "Invalid login" } }; } });
  assert.deepEqual(attempts, [{ email: "pin-4821@pickemjb.app", password: derivePlayerAuthPassword("4821", PEPPER) }], "no second try with an older password");
  assert.equal(auth.error.message, "Invalid login");
});

test("a player added by the Commissioner gets the hardened password, never one built from the PIN", async () => {
  database((table, calls) => {
    if (table === "players" && calls.some(([name]) => name === "insert")) return { data: { id: "p9", first_name: "Dee", login_pin: "4821", active: true, is_commissioner: false }, error: null };
    return { data: null, error: null };
  });
  const response = await players.POST(post("http://localhost/api/admin/players", { firstName: "Dee", pin: "4821" }));
  assert.equal(response.status, 201);
  const [created] = fixture.auth.filter(([name]) => name === "createUser");
  assert.equal(created[1].password, derivePlayerAuthPassword("4821", PEPPER));
  assert.ok(!created[1].password.includes("4821"), "the PIN is not in the password");
  assert.deepEqual(created[1].app_metadata, { pickem_credential_version: PLAYER_AUTH_CREDENTIAL_VERSION });
  assert.equal(insertOn("players").auth_user_id, "auth-new");
});

test("hardening existing sign-ins sets each the hardened password, and the receipt never carries a PIN", async () => {
  database((table) => (table === "players" ? { data: [{ id: "p1", login_pin: "1357", auth_user_id: "auth-1" }, { id: "p2", login_pin: "2468", auth_user_id: "auth-2" }], error: null } : { data: null, error: null }));
  const response = await credentials.POST(post("http://localhost/api/admin/security/player-credentials", { confirmation: "HARDEN PLAYER SIGN-INS" }));
  assert.equal(response.status, 200);
  const updates = fixture.auth.filter(([name]) => name === "updateUserById");
  assert.deepEqual(updates.map(([, id, change]) => [id, change.password]), [["auth-1", derivePlayerAuthPassword("1357", PEPPER)], ["auth-2", derivePlayerAuthPassword("2468", PEPPER)]]);
  assert.deepEqual(updates[0][2].app_metadata, { provider: "email", pickem_credential_version: PLAYER_AUTH_CREDENTIAL_VERSION }, "other account settings are kept");
  const receipt = insertOn("audit_logs");
  assert.equal(receipt.action, "player_auth_hardened");
  const written = JSON.stringify(receipt);
  for (const secret of ["1357", "2468", "login_pin", PEPPER]) assert.ok(!written.includes(secret), `the receipt never carries ${secret === PEPPER ? "the server secret" : secret}`);
});

test("hardening without the typed confirmation changes nothing", async () => {
  database(() => ({ data: [{ id: "p1", login_pin: "1357", auth_user_id: "auth-1" }], error: null }));
  const response = await credentials.POST(post("http://localhost/api/admin/security/player-credentials", { confirmation: "yes" }));
  assert.equal(response.status, 400);
  assert.deepEqual(fixture.auth, []);
});
