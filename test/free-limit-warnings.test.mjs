import assert from "node:assert/strict";
import test from "node:test";
import { composeLimitWarning, freeLimitsDue, newWarnings, overLimit, warningKey } from "../src/lib/free-limit-warnings.js";

const account = (id, used, limit, extra = {}) => ({ id, service: id, metric: "Credits", used, limit, unit: "credits", period: "month", ...extra });
const dec = new Date("2026-12-10T15:00:00Z");

test("only an account at or past 80% of a known free limit is over the mark, the fullest first; no reading or no limit is never guessed at", () => {
  const over = overLimit([account("odds-api", 399, 500), account("brevo", 240, 300), account("supabase", 480, 500), account("vercel", null, 4), account("sentry", 9000, null)]);
  assert.deepEqual(over.map((item) => [item.id, item.percent]), [["supabase", 96], ["brevo", 80]]);   // 399 of 500 is 79.8%: not yet
});

test("an account is warned about once a month: the same month stays quiet, the next month warns again, and old keys fall away", () => {
  const accounts = [account("odds-api", 420, 500)];
  const first = newWarnings(accounts, [], dec);
  assert.deepEqual(first.fresh.map((item) => item.id), ["odds-api"]);
  assert.deepEqual(first.keys, ["odds-api:2026-12"]);
  assert.equal(newWarnings(accounts, first.keys, new Date("2026-12-31T12:00:00Z")).fresh.length, 0);
  const january = newWarnings(accounts, first.keys, new Date("2027-01-01T06:00:00Z"));   // Jan 1, 1 AM Eastern
  assert.deepEqual(january.fresh.map((item) => item.id), ["odds-api"]);
  assert.deepEqual(january.keys, ["odds-api:2027-01"]);
  // The month is Eastern: Dec 31 at 11 PM Eastern is still December.
  assert.equal(warningKey("brevo", new Date("2027-01-01T04:00:00Z")), "brevo:2026-12");
});

test("the accounts are read every six hours", () => {
  assert.equal(freeLimitsDue(null, dec), true);
  assert.equal(freeLimitsDue("2026-12-10T09:30:00Z", dec), false);
  assert.equal(freeLimitsDue("2026-12-10T09:00:00Z", dec), true);
});

test("the warning names each account with its figures and says nothing paid is turned on", () => {
  const one = composeLimitWarning(overLimit([account("odds-api", 420, 500, { service: "The Odds API" })]));
  assert.equal(one.verdict, "The Odds API is at 84% of its free limit");
  assert.equal(one.lines[0], "The Odds API credits at 84% of the free limit (420 of 500 credits, month).");
  assert.match(one.lines.at(-1), /Nothing paid is turned on/);
  const two = composeLimitWarning(overLimit([account("a", 9, 10), account("b", 4.5, 5, { unit: "GB" })]));
  assert.equal(two.verdict, "2 free limits are past 80%");
  assert.equal(two.pushBody, "a 90% · b 90%. Free limits has the details.");
});
