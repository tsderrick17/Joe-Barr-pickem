import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

// The privileged Supabase client refuses to load in a browser bundle. Next resolves "server-only" to its own copy: an empty module for the server
// build and a module that throws for a client one. Loading the client the way a Client Component would must throw, so the secret key can never ship.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: new URL("../node_modules/next/dist/compiled/server-only/index.js", import.meta.url).href, format: "commonjs", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: "https://fixture.invalid", SUPABASE_SECRET_KEY: "fixture-secret-key" });

test("the privileged Supabase client cannot be loaded from a Client Component", async () => {
  await assert.rejects(import("../src/lib/supabase-admin.ts"), /cannot be imported from a Client Component/);
});
