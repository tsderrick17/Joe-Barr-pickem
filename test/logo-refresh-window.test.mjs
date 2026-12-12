import assert from "node:assert/strict";
import test from "node:test";
import { logoRefreshDue } from "../scripts/logo-refresh-window.mjs";
import { needsAPerson } from "../scripts/logo-refresh-merge.mjs";

// Automation audit 2026-12-06, item 2: GitHub starts scheduled jobs hours late, so the refresh runs on any day of its window (Eastern time).
test("the bowl window opens the Friday before Selection Sunday and runs through December 13", () => {
  assert.equal(logoRefreshDue(new Date("2026-12-03T17:00:00Z")), null); // Thursday
  assert.deepEqual(logoRefreshDue(new Date("2026-12-04T17:00:00Z")), { kind: "bowl", year: 2026 }); // the Friday
  assert.deepEqual(logoRefreshDue(new Date("2026-12-05T04:30:00Z")), { kind: "bowl", year: 2026 }); // a Friday run that started after midnight UTC
  assert.deepEqual(logoRefreshDue(new Date("2026-12-13T17:00:00Z")), { kind: "bowl", year: 2026 });
  assert.equal(logoRefreshDue(new Date("2026-12-14T17:00:00Z")), null);
  assert.deepEqual(logoRefreshDue(new Date("2029-11-30T17:00:00Z")), { kind: "bowl", year: 2029 }); // first Saturday is Dec 1
  assert.equal(logoRefreshDue(new Date("2027-11-30T17:00:00Z")), null);
});

test("the NFL window runs July 31 through August 10, Eastern", () => {
  assert.equal(logoRefreshDue(new Date("2027-07-30T17:00:00Z")), null);
  assert.deepEqual(logoRefreshDue(new Date("2027-07-31T17:00:00Z")), { kind: "nfl", year: 2027 });
  assert.deepEqual(logoRefreshDue(new Date("2027-08-01T03:00:00Z")), { kind: "nfl", year: 2027 }); // still July 31 in Eastern time
  assert.deepEqual(logoRefreshDue(new Date("2027-08-10T17:00:00Z")), { kind: "nfl", year: 2027 });
  assert.equal(logoRefreshDue(new Date("2027-08-11T17:00:00Z")), null);
});

// Item 3: a self-merge only for a touch-up that changed nothing but the logo screens.
test("a new logo, a big change, or a changed picture of another screen waits for a person", () => {
  assert.equal(needsAPerson({ largest: "12.4", outside: "0" }), null);
  assert.equal(needsAPerson({}), null);
  assert.match(needsAPerson({ largest: "new", outside: "0" }) ?? "", /new/);
  assert.match(needsAPerson({ largest: "48.0", outside: "0" }) ?? "", /changed a lot/);
  assert.match(needsAPerson({ largest: "9.0", outside: "2" }) ?? "", /2 pictures of a screen with no Bowl logo/);
});
