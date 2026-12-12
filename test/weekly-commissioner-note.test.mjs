import assert from "node:assert/strict";
import test from "node:test";
import { composeWeeklyNote, layoutWeeklyNote, noteSlot, weeklyNoteDue, weeklyNoteHtml, weekAhead } from "../src/lib/weekly-commissioner-note.js";

// Tuesday 2026-12-01 7:30 AM Eastern is 12:30 UTC (standard time); Tuesday 2026-10-06 7:30 AM Eastern is 11:30 UTC (daylight time).
const at = (iso) => new Date(iso);

test("the note's slot is the latest Tuesday 7:30 AM Eastern, in standard and daylight time", () => {
  assert.equal(noteSlot(at("2026-12-01T12:30:00Z")).toISOString(), "2026-12-01T12:30:00.000Z");
  assert.equal(noteSlot(at("2026-12-03T18:00:00Z")).toISOString(), "2026-12-01T12:30:00.000Z");   // Thursday: still this week's Tuesday
  assert.equal(noteSlot(at("2026-12-01T12:29:00Z")).toISOString(), "2026-11-24T12:30:00.000Z");   // Tuesday 7:29: last week's
  assert.equal(noteSlot(at("2026-10-06T11:30:00Z")).toISOString(), "2026-10-06T11:30:00.000Z");
  assert.equal(noteSlot(at("2026-11-03T13:00:00Z")).toISOString(), "2026-11-03T12:30:00.000Z");   // the Tuesday after the clocks go back
});

test("the note is due once a week, from Tuesday 7:30 AM Eastern, for a day at most, and never in the off-season", () => {
  const sentLastWeek = "2026-11-24T12:31:00Z";
  assert.equal(weeklyNoteDue({ now: at("2026-12-01T12:29:00Z"), lastSentAt: sentLastWeek, active: true }), false);   // 7:29: not yet
  assert.equal(weeklyNoteDue({ now: at("2026-12-01T12:30:00Z"), lastSentAt: sentLastWeek, active: true }), true);
  assert.equal(weeklyNoteDue({ now: at("2026-12-01T12:35:00Z"), lastSentAt: "2026-12-01T12:30:00Z", active: true }), false);   // sent this week
  assert.equal(weeklyNoteDue({ now: at("2026-12-02T11:00:00Z"), lastSentAt: sentLastWeek, active: true }), true);   // a late watchdog still sends Wednesday morning
  assert.equal(weeklyNoteDue({ now: at("2026-12-03T12:00:00Z"), lastSentAt: sentLastWeek, active: true }), false);  // never last week's note on Thursday
  assert.equal(weeklyNoteDue({ now: at("2026-12-01T12:30:00Z"), lastSentAt: null, active: true }), true);           // the very first one
  assert.equal(weeklyNoteDue({ now: at("2026-12-01T12:30:00Z"), lastSentAt: sentLastWeek, active: false }), false); // off-season: quiet
});

const good = {
  lines: { locked: 16, due: 16 }, games: { final: 16, kickedOff: 16 }, picks: { graded: 22, pending: 0 }, recap: { sent: true, scheduled: false },
  incidents: { open: 0, openedThisWeek: 0, resolvedThisWeek: 0 }, warnings: 0, credits: 412, next: { name: "Week 14", games: 15, firstKickoff: "Thu, Dec 3, 8:15 PM" },
};

test("a week that ran itself says All good, with a tick on every line", () => {
  const note = composeWeeklyNote(good);
  assert.equal(note.verdict, "All good");
  assert.ok(note.text.every((line) => line.startsWith("✓ ")));
  assert.ok(note.text.includes("✓ 16 of 16 lines locked on time."));
  assert.ok(note.text.includes("✓ The weekly recap went out."));
  assert.ok(note.text.includes("✓ Week 14: 15 games loaded, first kickoff Thu, Dec 3, 8:15 PM."));
});

test("anything short is a thing to look at, named in the verdict and on the phone", () => {
  const note = composeWeeklyNote({ ...good, lines: { locked: 15, due: 16 }, incidents: { open: 1, openedThisWeek: 2, resolvedThisWeek: 1 } });
  assert.equal(note.verdict, "2 things to look at");
  assert.ok(note.text.includes("! 15 of 16 lines locked on time."));
  assert.ok(note.text.includes("! 1 incident still open."));
  assert.match(note.pushBody, /15 of 16 lines/);
  assert.match(note.pushBody, /1 incident still open/);
});

test("a part that could not be read is never called fine", () => {
  const note = composeWeeklyNote({ ...good, recap: null, credits: null });
  assert.equal(note.verdict, "Mostly good: 2 parts could not be checked");
  assert.ok(note.text.includes("? The weekly recap could not be checked."));
  assert.ok(note.text.includes("? Odds credits left could not be read."));
  assert.ok(!note.text.some((line) => line.startsWith("✓") && /recap|credits/.test(line)));
});

test("a quiet week with no games says so rather than counting zeros as problems", () => {
  const note = composeWeeklyNote({ ...good, lines: { locked: 0, due: 0 }, games: { final: 0, kickedOff: 0 }, picks: { graded: 0, pending: 0 }, recap: { sent: false, scheduled: false } });
  assert.equal(note.verdict, "All good");
  assert.ok(note.text.includes("✓ No games were played this week."));
});

test("the week ahead on Tuesday morning is the next week, not the week just played (owner, 2026-12-02)", () => {
  const played = { name: "Week 12", status: "active", games: 0, firstKickoff: null };
  const coming = { name: "Week 13", status: "upcoming", games: 16, firstKickoff: "Thu, Dec 3, 8:15 PM" };
  assert.deepEqual(weekAhead([played, coming]), { name: "Week 13", games: 16, firstKickoff: "Thu, Dec 3, 8:15 PM" });
  // A week in progress with games still ahead is named first.
  assert.deepEqual(weekAhead([{ ...played, games: 2, firstKickoff: "Mon, Nov 30, 8:15 PM" }, coming]).name, "Week 12");
  // Only a week still to open with no games is flagged.
  assert.deepEqual(weekAhead([played, { ...coming, games: 0, firstKickoff: null }]), { name: "Week 13", games: 0, firstKickoff: null });
  assert.equal(weekAhead([played]), null, "the season's last week, all played: nothing to report");
  assert.equal(weekAhead([]), null);
});

test("free limits in the note: all under 80% is a tick, each one past it is a line to look at, and an unreadable reading is never called fine", () => {
  assert.ok(composeWeeklyNote({ ...good, limits: [] }).text.includes("✓ Every free limit is under 80%."));
  const close = composeWeeklyNote({ ...good, limits: [{ service: "Brevo", metric: "Emails today", percent: 85 }] });
  assert.equal(close.verdict, "1 thing to look at");
  assert.ok(close.text.includes("! Brevo emails today at 85% of the free limit."));
  assert.ok(composeWeeklyNote({ ...good, limits: null }).text.includes("? Free limits could not be read."));
  assert.equal(composeWeeklyNote(good).text.some((line) => line.includes("free limit")), false);   // built without them: left out
});

test("decisions waiting in the note: each kind named with where to settle it, a tick when none, never called fine when unreadable", () => {
  assert.ok(composeWeeklyNote({ ...good, decisions: { corrections: 0, bowlChanges: 0, scheduleReviews: 0 } }).text.includes("✓ Nothing is waiting for your decision."));
  const waiting = composeWeeklyNote({ ...good, decisions: { corrections: 1, bowlChanges: 2, scheduleReviews: 1 } });
  assert.ok(waiting.text.includes("! 1 score correction from ESPN waiting: Apply or Keep as is on Game day."));
  assert.ok(waiting.text.includes("! 2 Bowl changes waiting under Bowl Pool → Fix a bowl."));
  assert.ok(waiting.text.includes("! 1 NFL schedule change held for your review."));
  assert.equal(waiting.verdict, "3 things to look at");
  assert.ok(composeWeeklyNote({ ...good, decisions: null }).text.includes("? Decisions waiting for you could not be read."));
  assert.ok(!composeWeeklyNote(good).text.some((line) => /decision/i.test(line)), "left out when the note was built without them");
});

// Owner, 2026-12-11: the redesign as shown. The week in four short tables, every warning by name (2026-12-09: "what are the 3 small problems?").
const week = {
  lines: { locked: 14, due: 14 }, games: { final: 14, kickedOff: 14 }, picks: { graded: 22, pending: 0 }, recap: { sent: true, scheduled: false },
  incidents: { open: 0, openedThisWeek: 0, resolvedThisWeek: 0 }, warnings: 3, credits: 447,
  warningList: [{ message: "ESPN could not be read for postponed or cancelled NFL games.", occurrences: 428 }, { message: "Health check (score workers) answered slowly.", occurrences: 1 }, { message: "Health check (line-lock workers) answered slowly.", occurrences: 1 }],
  next: { name: "Week 15", games: 15, firstKickoff: "Thu 8:15 PM" }, bowl: { players: 6, firstBowl: "Sat Dec 13" },
  limits: [], decisions: { corrections: 0, bowlChanges: 0, scheduleReviews: 0 },
};

test("the note is laid out in four tables, each warning named with how often it was seen", () => {
  const note = layoutWeeklyNote(week);
  assert.equal(note.verdict, "All good");
  assert.equal(note.subtitle, "The pool ran itself. Nothing needs you.");
  assert.deepEqual(note.sections.map((section) => section.title), ["Last week", "Worked around · 3", "Coming up", "Accounts"]);
  assert.deepEqual(note.sections[0].rows.map((row) => `${row.label}: ${row.value}`), ["Lines locked on time: 14 / 14", "Games final: 14 / 14", "Picks graded: 22 / 22", "Weekly recap: Sent", "Incidents: None"]);
  assert.deepEqual(note.sections[1].rows.map((row) => row.value), ["Seen 428 times", "Seen 1 time", "Seen 1 time"]);
  assert.deepEqual(note.sections[2].rows.map((row) => `${row.label}: ${row.value}`), ["Week 15: 15 games · Thu 8:15 PM", "Bowl Pool: 6 players · first bowl Sat Dec 13"]);
  assert.deepEqual(note.sections[3].rows.map((row) => `${row.label}: ${row.value}`), ["Odds credits: 447 left this month", "Free limits: All under 80%", "Waiting on you: Nothing"]);
});

test("a part that needs a look or could not be read is marked so, never shown as fine", () => {
  const note = layoutWeeklyNote({ ...week, picks: { graded: 20, pending: 2 }, credits: null, warnings: 7, decisions: { corrections: 1, bowlChanges: 0, scheduleReviews: 0 } });
  assert.equal(note.verdict, "2 things to look at");
  assert.equal(note.subtitle, "2 things below need a look.");
  assert.deepEqual(note.sections[0].rows[2], { label: "Picks graded", value: "20 / 22", mark: "look" });
  assert.equal(note.sections[1].rows.at(-1).label, "4 others on Health");
  assert.deepEqual(note.sections[3].rows[0], { label: "Odds credits", value: "Could not be read", mark: "unknown" });
  assert.deepEqual(note.sections[3].rows.at(-1), { label: "Waiting on you", value: "1 score correction (Game day)", mark: "look" });
});

test("the email carries every row, escaped, with the Desk button and the footer", () => {
  const html = weeklyNoteHtml(layoutWeeklyNote({ ...week, warningList: [{ message: "A <b> & \"quoted\" warning", occurrences: 2 }], warnings: 1 }), { footer: "Every Tuesday.", link: "https://pickemjb.vercel.app/admin" });
  assert.match(html, /A &lt;b&gt; &amp; &quot;quoted&quot; warning/);
  assert.match(html, /Seen 2 times/);
  assert.match(html, /href="https:\/\/pickemjb\.vercel\.app\/admin"/);
  assert.match(html, /Every Tuesday\./);
  assert.doesNotMatch(html, /<b> &/);
});
