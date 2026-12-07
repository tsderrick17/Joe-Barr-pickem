import test from "node:test";
import assert from "node:assert/strict";
import { backupSpreadFor, lineBackupDue } from "../src/lib/bowl-line-backup.js";

// ESPN: Kennesaw State at Tulsa. CollegeFootballData keeps ESPN's game ids; its spread is its home team's.
const event = { id: "401874403", date: "2026-12-15T22:30Z", competitions: [{ competitors: [
  { homeAway: "home", team: { location: "Tulsa", shortDisplayName: "Tulsa", displayName: "Tulsa Golden Hurricane" } },
  { homeAway: "away", team: { location: "Kennesaw State", shortDisplayName: "Kennesaw St", displayName: "Kennesaw State Owls" } },
] }] };
const game = (lines, extra = {}) => ({ id: 401874403, startDate: "2026-12-15T22:30:00.000Z", homeTeam: "Tulsa", awayTeam: "Kennesaw State", lines, ...extra });

test("the early-line backup gives ESPN's game its sportsbook spread, the consensus first, in ESPN's sign (negative favours ESPN's home team)", () => {
  assert.deepEqual(backupSpreadFor(event, [game([{ provider: "Bovada", spread: -7 }, { provider: "consensus", spread: -7.5 }])]), { spread: -7.5, provider: "consensus" });
  assert.deepEqual(backupSpreadFor(event, [game([{ provider: "Bovada", spread: "-6.5" }])]), { spread: -6.5, provider: "Bovada" });
});

test("a bowl listed the other way round (neutral site) has its spread flipped, so the favourite stays the same school", () => {
  const flipped = { id: 999, startDate: "2026-12-15T22:30:00.000Z", homeTeam: "Kennesaw State", awayTeam: "Tulsa", lines: [{ provider: "consensus", spread: 7.5 }] };
  assert.deepEqual(backupSpreadFor(event, [flipped]), { spread: -7.5, provider: "consensus" });
});

test("no game, no lines, or no number: no backup line", () => {
  assert.equal(backupSpreadFor(event, []), null);
  assert.equal(backupSpreadFor(event, [game([])]), null);
  assert.equal(backupSpreadFor(event, [game([{ provider: "consensus", spread: null }])]), null);
});

test("the backup is read only in the first quarter hour of every second hour, 7 AM to 9 PM Eastern", () => {
  assert.equal(lineBackupDue(new Date("2026-12-07T12:05:00Z")), true);    // 7:05 AM EST
  assert.equal(lineBackupDue(new Date("2026-12-07T18:14:00Z")), true);    // 1:14 PM
  assert.equal(lineBackupDue(new Date("2026-12-08T00:00:00Z")), true);    // 7:00 PM
  assert.equal(lineBackupDue(new Date("2026-12-07T14:05:00Z")), true);    // 9:05 AM
  assert.equal(lineBackupDue(new Date("2026-12-07T12:15:00Z")), false);   // 7:15 AM
  assert.equal(lineBackupDue(new Date("2026-12-07T15:05:00Z")), false);   // 10:05 AM
  assert.equal(lineBackupDue(new Date("2026-12-08T03:05:00Z")), false);   // 10:05 PM
});
