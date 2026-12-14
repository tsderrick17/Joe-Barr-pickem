import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shownTiebreaker } from "../src/lib/bowl-pool.js";

const kickoff = "2027-01-19T00:30:00Z";

test("another player's tiebreaker stays hidden until the title game kicks off, then shows (owner, 2026-12-14)", () => {
  assert.equal(shownTiebreaker(51, { own: false, titleKickoff: kickoff, now: new Date("2026-12-14T12:00:00Z") }), null);
  assert.equal(shownTiebreaker(51, { own: false, titleKickoff: kickoff, now: new Date("2027-01-19T00:29:59Z") }), null);
  assert.equal(shownTiebreaker(51, { own: false, titleKickoff: kickoff, now: new Date("2027-01-19T00:30:00Z") }), 51);
  assert.equal(shownTiebreaker(51, { own: false, titleKickoff: null, now: new Date("2027-02-01T00:00:00Z") }), null, "no title game named: hidden");
});

test("a player always sees their own tiebreaker; no guess is null", () => {
  assert.equal(shownTiebreaker(48, { own: true, titleKickoff: kickoff, now: new Date("2026-12-14T12:00:00Z") }), 48);
  assert.equal(shownTiebreaker(null, { own: false, titleKickoff: kickoff, now: new Date("2027-02-01T00:00:00Z") }), null);
});

test("the Bowl Pool read masks every standings row's guess with shownTiebreaker", () => {
  const route = readFileSync(new URL("../src/app/api/bowl-pool/route.ts", import.meta.url), "utf8");
  assert.match(route, /tiebreakerTotal: shownTiebreaker\(row\.tiebreakerTotal, \{ own: row\.playerId === player\.id/);
  assert.equal((route.match(/tiebreakerTotal: entry\.championship_total_guess/g) ?? []).length, 1, "others' guesses reach the reply in one place, the standings, which are masked");
  assert.doesNotMatch(route, /allEntries,|entries: allEntries/, "the raw entries are never sent");
});
