import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

// How a PIN sign-in behaves (fingerprints only, cooldown, hardened password, clearing failures) runs in pin-login-route.test.mjs; every place
// that sets a sign-in password (sign-in, adding a player, hardening) in player-credentials-routes.test.mjs. What stays here is the database rule.
test("the attack-alert tables count distinct PIN fingerprints, never PINs, and are private", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20260818010000_add_pin_attack_alerts.sql", import.meta.url), "utf8");
  assert.match(migration, /count\(distinct pin_fingerprint\)/);
  assert.match(migration, /threshold <> 10/);
  assert.match(migration, /revoke all on table public\.pin_login_attempts, public\.pin_login_incidents from public, anon, authenticated/);
  assert.doesNotMatch(migration, /login_pin/);
});
