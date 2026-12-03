import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { composeOpeningReadiness, firstLockAt, openingCheckDue, openingRunDue, openingSeason } from "../src/lib/opening-readiness.js";

const DAY = 24 * 60 * 60 * 1000;
const periods = [
  { id: "pre", display_name: "Preseason", display_order: 0, period_type: "preseason" },
  { id: "w1", display_name: "Week 1", display_order: 1, period_type: "regular" },
  { id: "w2", display_name: "Week 2", display_order: 2, period_type: "regular" },
];
const games = [
  { scoring_period_id: "w1", line_lock_at: "2027-09-12T12:00:00Z", status: "scheduled" },
  { scoring_period_id: "w1", line_lock_at: "2027-09-09T12:00:00Z", status: "scheduled" },
  { scoring_period_id: "w1", line_lock_at: "2027-09-08T12:00:00Z", status: "postponed" },
  { scoring_period_id: "w2", line_lock_at: "2027-09-01T12:00:00Z", status: "scheduled" },
];
const firstLock = new Date("2027-09-09T12:00:00Z");

test("the first lock is Week 1's earliest lock of a playable game", () => {
  assert.equal(firstLockAt(periods, games)?.toISOString(), firstLock.toISOString());
  assert.equal(firstLockAt(periods.filter((period) => period.id !== "w1"), games), null);
  assert.equal(firstLockAt(periods, games.filter((game) => game.scoring_period_id !== "w1")), null);
});

test("looked at only in Eastern August and September, every six hours", () => {
  assert.equal(openingSeason(new Date("2027-07-31T12:00:00Z")), false);
  assert.equal(openingSeason(new Date("2027-08-01T12:00:00Z")), true);
  assert.equal(openingSeason(new Date("2027-09-30T12:00:00Z")), true);
  assert.equal(openingSeason(new Date("2027-10-01T12:00:00Z")), false);
  const now = new Date("2027-09-01T12:00:00Z");
  assert.equal(openingCheckDue(undefined, now), true);
  assert.equal(openingCheckDue(new Date(now.getTime() - 5 * 60 * 60 * 1000).toISOString(), now), false);
  assert.equal(openingCheckDue(new Date(now.getTime() - 6 * 60 * 60 * 1000).toISOString(), now), true);
});

test("the first run is due a week before the first lock, once a season", () => {
  const at = (msBefore) => new Date(firstLock.getTime() - msBefore);
  assert.equal(openingRunDue({ firstLock, now: at(8 * DAY), season: 2027 }), null);
  assert.equal(openingRunDue({ firstLock, now: at(7 * DAY), season: 2027 }), "first");
  assert.equal(openingRunDue({ firstLock, now: at(3 * DAY), season: 2027, previous: { season: 2027, sent: ["first"], status: "ready" } }), null);
  assert.equal(openingRunDue({ firstLock, now: at(3 * DAY), season: 2027, previous: { season: 2026, sent: ["first", "follow-up"], status: "ready" } }), "first");
  assert.equal(openingRunDue({ firstLock: null, now: at(3 * DAY), season: 2027 }), null);
  assert.equal(openingRunDue({ firstLock, now: firstLock, season: 2027 }), null, "nothing once the first lock has passed");
});

test("a day before the lock it runs again only when the first run found something", () => {
  const now = new Date(firstLock.getTime() - 20 * 60 * 60 * 1000);
  assert.equal(openingRunDue({ firstLock, now, season: 2027, previous: { season: 2027, sent: ["first"], status: "attention" } }), "follow-up");
  assert.equal(openingRunDue({ firstLock, now, season: 2027, previous: { season: 2027, sent: ["first"], status: "setup" } }), "follow-up");
  assert.equal(openingRunDue({ firstLock, now, season: 2027, previous: { season: 2027, sent: ["first"], status: "ready" } }), null);
  assert.equal(openingRunDue({ firstLock, now, season: 2027, previous: { season: 2027, sent: ["first", "follow-up"], status: "attention" } }), null);
  assert.equal(openingRunDue({ firstLock, now, season: 2027 }), "first", "a first run missed until the last day still goes out");
});

test("the note marks each check and names what to fix", () => {
  const ready = composeOpeningReadiness({ status: "ready", checks: [{ label: "Week 1 is on the board", detail: "Week 1 has 16 playable games.", state: "ready" }] }, firstLock);
  assert.equal(ready.verdict, "Ready for Week 1");
  assert.match(ready.lines[0], /^The first line lock is Thu, Sep 9, 8:00 AM ET\.$/);
  assert.equal(ready.lines[1], "✓ Week 1 is on the board: Week 1 has 16 playable games.");
  assert.match(ready.pushBody, /^Every Week 1 check passed\./);

  const attention = composeOpeningReadiness({
    status: "attention",
    checks: [
      { label: "Automation is armed", detail: "Brevo sender needs attention.", state: "attention" },
      { label: "Reminder delivery has a clean runway", detail: "Run Season Readiness after reminders are configured.", state: "setup" },
    ],
  }, firstLock, { followUp: true, automationAvailable: false });
  assert.equal(attention.verdict, "1 thing to fix before Week 1");
  assert.match(attention.lines[0], /This is the day-before check\.$/);
  assert.equal(attention.lines[1], "! Automation is armed: Brevo sender needs attention.");
  assert.equal(attention.lines[2], "? Reminder delivery has a clean runway: Run Season Readiness after reminders are configured.");
  assert.ok(attention.lines.some((line) => line.startsWith("? The launch preflight could not be read")));
  assert.equal(attention.pushBody, "Automation is armed. Season has the details.");

  assert.equal(composeOpeningReadiness({ status: "setup", checks: [{ label: "A", detail: "b", state: "setup" }] }, firstLock).verdict, "Week 1 is not fully set up yet");
});

test("the watchdog records the run before it sends, and the Season page reads the same checklist", async () => {
  const watchdog = await readFile(new URL("../src/lib/automation-watchdog.ts", import.meta.url), "utf8");
  const route = await readFile(new URL("../src/app/api/admin/opening-week-checklist/route.ts", import.meta.url), "utf8");
  const body = watchdog.slice(watchdog.indexOf("async function maybeRunOpeningReadiness"));
  assert.ok(body.indexOf("openingReadiness: record") < body.indexOf("noteCommissioners("), "recorded before it is sent");
  assert.match(body, /kind: "readiness"/);
  assert.match(watchdog, /loadOpeningWeekChecklist/);
  assert.match(route, /loadOpeningWeekChecklist/);
});
