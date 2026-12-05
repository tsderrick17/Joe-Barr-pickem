import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

// The NFL score worker and the Bowl score worker run on their own schedules (the Bowl one every fifteen minutes from
// its own endpoint), so a slow or failing Bowl sync can never hold up NFL grading. Loading the NFL route records every
// module it pulls in; the Bowl sync must not be one of them. The Bowl route itself runs in sync-bowl-scores-route.test.mjs.
const loaded = new Set();
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    const resolved = nextResolve(specifier, context);
    loaded.add(resolved.url);
    return resolved;
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-publishable-key";
process.env.SUPABASE_SECRET_KEY = "fixture-secret-key";

test("the NFL score worker never loads the Bowl Pool sync", async () => {
  const { POST } = await import("../src/app/api/cron/sync-scores/route.ts");
  assert.equal(typeof POST, "function");
  assert.ok([...loaded].some((url) => url.endsWith("/src/lib/sync-final-scores.ts")), "the NFL sync is loaded");
  const bowlSync = [...loaded].filter((url) => /\/src\/lib\/(?:sync-bowl-pool|bowl-sync-[a-z-]+)\.ts$/.test(url));
  assert.deepEqual(bowlSync, []);
});
