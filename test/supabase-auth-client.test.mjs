import "./helpers/typescript-renderer.mjs";
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createClient } from "@supabase/supabase-js";

// The browser loads only Supabase's sign-in part (src/lib/supabase-auth.ts) instead of the whole supabase-js kit. A player's
// saved session must carry over: the sign-in part has to talk to the same address, with the same headers, and read the
// same saved session as the full client did.
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://abcdefghijklmnop.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test-only-key";
const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
// A browser page, as far as the sign-in code looks: it keeps the session in localStorage only there.
globalThis.window = globalThis;
globalThis.document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};

const { supabaseAuth } = await import("../src/lib/supabase-auth.ts");
const full = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: true, detectSessionInUrl: false },
});

test("the sign-in client reads the same saved session as the full supabase-js client", () => {
  assert.equal(supabaseAuth.storageKey, full.auth.storageKey);
  assert.equal(supabaseAuth.storageKey, "sb-abcdefghijklmnop-auth-token");
});

test("the sign-in client talks to the same address with the same key", () => {
  assert.equal(supabaseAuth.url, full.auth.url);
  assert.equal(supabaseAuth.headers.apikey, full.auth.headers.apikey);
  assert.equal(supabaseAuth.headers.Authorization, full.auth.headers.Authorization);
  assert.equal(supabaseAuth.flowType, full.auth.flowType);
});

test("a session saved by the full client is the one the sign-in client finds", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  memory.set(full.auth.storageKey, JSON.stringify({ access_token: "a", refresh_token: "r", expires_at: expiresAt, expires_in: 3600, token_type: "bearer", user: { id: "player-1" } }));
  const { data } = await supabaseAuth.getSession();
  assert.equal(data.session?.user.id, "player-1");
});

// Both clients keep a refresh timer and a tab-to-tab channel open in a page; close them so the test run can finish.
after(async () => {
  await supabaseAuth.stopAutoRefresh();
  await full.auth.stopAutoRefresh();
  full.realtime.disconnect();
  // In a page each client also opens a BroadcastChannel to hear sign-ins from other tabs.
  supabaseAuth.broadcastChannel?.close();
  full.auth.broadcastChannel?.close();
});
