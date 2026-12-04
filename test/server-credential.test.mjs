import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

// The real server client module, loaded fresh under each set of environment variables, with the Supabase SDK replaced by a recorder:
// the managed service-role key wins whenever it is set, the older secret key is only a named fallback, and nothing is built without one.
const created = globalThis.serverCredentialCreated = [];
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    if (specifier === "@supabase/supabase-js") return { url: "data:text/javascript,export const createClient = (url, key) => { globalThis.serverCredentialCreated.push(key); return {}; };", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
let load = 0;
const loadWith = async (environment) => {
  const saved = { ...process.env };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
  for (const key of ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY"]) {
    if (environment[key] === undefined) delete process.env[key];
    else process.env[key] = environment[key];
  }
  created.length = 0;
  try {
    const admin = await import(`../src/lib/supabase-admin.ts?load=${++load}`);
    return { source: admin.supabaseServerCredentialSource, fallback: admin.supabaseServerCredentialUsesFallback, key: created[0] };
  } finally {
    process.env = saved;
  }
};

test("the managed service-role key is used whenever it is set, even beside the older secret key", async () => {
  assert.deepEqual(await loadWith({ SUPABASE_SERVICE_ROLE_KEY: "managed", SUPABASE_SECRET_KEY: "older" }), { source: "SUPABASE_SERVICE_ROLE_KEY", fallback: false, key: "managed" });
  assert.deepEqual(await loadWith({ SUPABASE_SERVICE_ROLE_KEY: "managed" }), { source: "SUPABASE_SERVICE_ROLE_KEY", fallback: false, key: "managed" });
});

test("the older secret key is used only when the managed one is missing, and says it is the fallback", async () => {
  assert.deepEqual(await loadWith({ SUPABASE_SECRET_KEY: "older" }), { source: "SUPABASE_SECRET_KEY", fallback: true, key: "older" });
});

test("with neither key the server client refuses to load", async () => {
  await assert.rejects(loadWith({}), { message: "Missing server-side Supabase configuration." });
  assert.equal(created.length, 0);
});
