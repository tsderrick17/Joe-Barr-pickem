import assert from "node:assert/strict";
import test from "node:test";
import { AuthClient } from "@supabase/auth-js";
import { refusalCode, renewalCouldNotAnswer, tokenWasRefused } from "../src/lib/sign-in-verdict.js";
import { refusalReport } from "../src/lib/sign-in-refusal-report.js";

// When the app may send a player to the PIN screen (owner, 2026-12-15, after the Dec 12 loop): only for a sign-in that was turned down, never
// because the sign-in service could not answer. The server's token check is run with the real Supabase client against a scripted service.
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = (exp, header = { alg: "ES256", typ: "JWT", kid: "key-1" }) => `${encode(header)}.${encode({ sub: "user-1", exp, role: "authenticated" })}.${Buffer.from("signature").toString("base64url")}`;
const now = () => Math.floor(Date.now() / 1000);

/** The server's checker, as authenticate-active-player.ts builds it, with the sign-in service's answers scripted. */
function checker(answer) {
  return new AuthClient({ url: "https://fixture.invalid/auth/v1", headers: { apikey: "fixture" }, persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, fetch: async (input) => answer(String(input)) });
}

test("the server says 'sign in again' only for a token the check turns down, and 'try again' when the check cannot be made", async () => {
  const neverAsked = checker(() => { throw new Error("the service is not asked about an expired token"); });
  const expired = await neverAsked.getClaims(token(now() - 30));
  assert.equal(tokenWasRefused(expired.error), true, "expired");
  const malformed = await neverAsked.getClaims("not-a-token");
  assert.equal(tokenWasRefused(malformed.error), true, "malformed");

  // The signing keys cannot be fetched: a gateway that answers 401 or 403, a 500, a network failure. None of them says anything about the token.
  for (const [label, answer] of [
    ["key list answered 401", () => new Response(JSON.stringify({ message: "Invalid API key" }), { status: 401, headers: { "content-type": "application/json" } })],
    ["key list answered 403", () => new Response(JSON.stringify({ message: "Forbidden" }), { status: 403, headers: { "content-type": "application/json" } })],
    ["key list answered 500", () => new Response("oops", { status: 500 })],
    ["key list unreachable", () => { throw new TypeError("fetch failed"); }],
  ]) {
    const result = await checker(answer).getClaims(token(now() + 600)).catch((error) => ({ error }));
    assert.ok(result.error, label);
    assert.equal(tokenWasRefused(result.error), false, label);
  }

  // A token the service itself says no longer has a session (the fallback check for a token without a key id).
  const signedOut = checker((url) => url.endsWith("/user") ? new Response(JSON.stringify({ code: 403, error_code: "session_not_found", msg: "Session from session_id claim in JWT does not exist" }), { status: 403, headers: { "content-type": "application/json" } }) : new Response("{}", { status: 404 }));
  const gone = await signedOut.getClaims(token(now() + 600, { alg: "HS256", typ: "JWT" }));
  assert.equal(tokenWasRefused(gone.error), true, "session not found");
});

test("a renewal that cannot reach the sign-in service is told apart from one it turned down", () => {
  for (const error of [{ name: "AuthRetryableFetchError", status: 0 }, { name: "AuthRetryableFetchError", status: 504 }, { name: "AuthRefreshDiscardedError" }, { name: "AuthApiError", status: 500 }, { name: "AuthApiError", status: 429 }, new TypeError("Load failed")]) {
    assert.equal(renewalCouldNotAnswer(error), true, JSON.stringify(error));
  }
  for (const error of [null, undefined, { name: "AuthApiError", status: 400, code: "refresh_token_not_found" }, { name: "AuthApiError", status: 400, code: "refresh_token_already_used" }, { message: "refresh token revoked" }]) {
    assert.equal(renewalCouldNotAnswer(error), false, JSON.stringify(error));
  }
  assert.equal(refusalCode({ code: "refresh_token_already_used" }), "refresh_token_already_used");
  assert.equal(refusalCode({ name: "AuthSessionMissingError" }), "authsessionmissingerror");
  assert.equal(refusalCode("x"), "unknown");
});

test("the report a phone sends with a PIN sign-in is a short code, a page and a recent time, or nothing", () => {
  const at = new Date(Date.UTC(2026, 11, 15, 3, 8)).toISOString();
  const nowMs = Date.parse(at) + 60_000;
  assert.deepEqual(refusalReport({ why: "renewal-refused:refresh_token_already_used", page: "/clubhouse", at }, nowMs), { why: "renewal-refused:refresh_token_already_used", page: "/clubhouse", at });
  assert.deepEqual(refusalReport({ why: "lost", page: "javascript:alert(1)", at }, nowMs), { why: "lost", page: null, at });
  for (const raw of [null, "lost", { why: "Lost <b>", at }, { why: "lost", at: "yesterday" }, { why: "lost", at: new Date(nowMs - 25 * 3600_000).toISOString() }, { why: "x".repeat(61), at }]) {
    assert.equal(refusalReport(raw, nowMs), null, JSON.stringify(raw));
  }
});
