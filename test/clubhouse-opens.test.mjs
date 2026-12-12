import test from "node:test";
import assert from "node:assert/strict";
import { CLUBHOUSE_OPENS_AT, clubhouseOpenUnder } from "../src/lib/clubhouse-opens.js";

test("the clubhouse opens itself to every player at 3 AM Eastern on August 1, 2027", () => {
  assert.equal(CLUBHOUSE_OPENS_AT, "2027-08-01T07:00:00.000Z");
  assert.equal(clubhouseOpenUnder(null, new Date("2027-08-01T06:59:59Z")), false);   // 2:59:59 AM EDT
  assert.equal(clubhouseOpenUnder(null, new Date("2027-08-01T07:00:00Z")), true);
  assert.equal(clubhouseOpenUnder(null, new Date("2027-12-01T12:00:00Z")), true);
});

test("the Commissioner's switch overrides the date either way", () => {
  assert.equal(clubhouseOpenUnder(true, new Date("2026-12-12T12:00:00Z")), true);    // opened early
  assert.equal(clubhouseOpenUnder(false, new Date("2027-09-01T12:00:00Z")), false);  // held closed after the date
  assert.equal(clubhouseOpenUnder(false, new Date("2026-12-12T12:00:00Z")), false);
});
