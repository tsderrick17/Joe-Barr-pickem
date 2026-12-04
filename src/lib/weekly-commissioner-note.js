import { easternDateTimeToUtc, easternParts } from "./eastern-time.js";

/**
 * The Commissioner's Tuesday note (autopilot, owner 2026-11-29): one plain message a week that says the pool ran itself, or names what needs a
 * look. The rules here are pure (when it is due, what it says); the watchdog gathers the week's facts and sends it.
 */

/** Tuesday 7:30 AM Eastern: an hour after the weekly recap becomes eligible, so the note can say whether it went out. */
const NOTE_WEEKDAY = "Tuesday";
const NOTE_HOUR = 7;
const NOTE_MINUTE = 30;

/** This week's send time (the most recent Tuesday 7:30 AM Eastern at or before `now`). @param {Date} now */
export function noteSlot(now) {
  const today = easternParts(now);
  const order = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const back = (order.indexOf(today.weekday) - order.indexOf(NOTE_WEEKDAY) + 7) % 7;
  // Walk back by whole Eastern days from noon today, so a daylight-saving change can never land on the wrong date.
  const noon = easternDateTimeToUtc(today.year, today.month, today.day, 12);
  const tuesday = easternParts(new Date(noon.getTime() - back * 24 * 60 * 60 * 1000));
  let slot = easternDateTimeToUtc(tuesday.year, tuesday.month, tuesday.day, NOTE_HOUR, NOTE_MINUTE);
  if (slot.getTime() > now.getTime()) {
    const before = easternParts(new Date(slot.getTime() - 7 * 24 * 60 * 60 * 1000 + 6 * 60 * 60 * 1000));
    slot = easternDateTimeToUtc(before.year, before.month, before.day, NOTE_HOUR, NOTE_MINUTE);
  }
  return slot;
}

/**
 * Whether the note is due now: this week's slot has come, it has not been sent since, and it is not more than a day late (a watchdog that was down
 * all Tuesday does not send last week's note on Thursday; the next one comes the following Tuesday).
 * @param {{ now: Date, lastSentAt: string | null | undefined, active: boolean }} facts
 */
export function weeklyNoteDue({ now, lastSentAt, active }) {
  if (!active) return false;
  const slot = noteSlot(now);
  if (now.getTime() - slot.getTime() > 24 * 60 * 60 * 1000) return false;
  const last = lastSentAt ? Date.parse(lastSentAt) : NaN;
  return !Number.isFinite(last) || last < slot.getTime();
}

/**
 * @typedef {{
 *   lines: { locked: number, due: number } | null,
 *   games: { final: number, kickedOff: number } | null,
 *   picks: { graded: number, pending: number } | null,
 *   recap: { sent: boolean, scheduled: boolean } | null,
 *   incidents: { open: number, openedThisWeek: number, resolvedThisWeek: number } | null,
 *   warnings: number | null,
 *   credits: number | null,
 *   next: { name: string, games: number, firstKickoff: string | null } | null,
 *   limits?: Array<{ service: string, metric: string, percent: number }> | null,
 *   decisions?: { corrections: number, bowlChanges: number, scheduleReviews: number } | null,
 * }} WeekFacts
 */

/**
 * The week ahead, from the active week and the next one to open (in order), each with the games still to kick off. On Tuesday morning the week
 * just played is still the active one (the handoff is Wednesday), with nothing left to kick off; that is not "no games loaded" (owner,
 * 2026-12-02: a note said Week 12 had none), so the first week with games ahead is the one named. Only a week still to open with none is
 * flagged; the active week alone with none left (the season's last week) is nothing to report.
 * @param {Array<{ name: string, status: string, games: number, firstKickoff: string | null }>} weeks
 * @returns {WeekFacts["next"]}
 */
export function weekAhead(weeks) {
  const withGames = weeks.find((week) => week.games > 0);
  if (withGames) return { name: withGames.name, games: withGames.games, firstKickoff: withGames.firstKickoff };
  const toOpen = weeks.find((week) => week.status !== "active");
  return toOpen ? { name: toOpen.name, games: 0, firstKickoff: null } : null;
}

/** @param {number} count @param {string} one @param {string} [many] */
const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * The note itself: a verdict, then one short line per part of the week, each a mark (✓ fine, ! needs a look, ? could not be read) and its words.
 * A part that could not be read is never called fine. @param {WeekFacts} facts
 */
export function composeWeeklyNote(facts) {
  /** @type {Array<{ mark: "ok" | "look" | "unknown", text: string }>} */
  const rows = [];
  const add = (/** @type {"ok" | "look" | "unknown"} */ mark, /** @type {string} */ text) => rows.push({ mark, text });

  if (!facts.lines) add("unknown", "Line locks could not be read.");
  else if (facts.lines.due === 0) add("ok", "No lines were due this week.");
  else add(facts.lines.locked === facts.lines.due ? "ok" : "look", `${facts.lines.locked} of ${plural(facts.lines.due, "line")} locked on time.`);

  if (!facts.games) add("unknown", "Finals could not be read.");
  else if (facts.games.kickedOff === 0) add("ok", "No games were played this week.");
  else add(facts.games.final === facts.games.kickedOff ? "ok" : "look", `${facts.games.final} of ${plural(facts.games.kickedOff, "game")} final.`);

  if (!facts.picks) add("unknown", "Grading could not be read.");
  else if (facts.picks.graded + facts.picks.pending > 0) add(facts.picks.pending === 0 ? "ok" : "look", facts.picks.pending === 0 ? `All ${plural(facts.picks.graded, "pick")} graded.` : `${plural(facts.picks.pending, "pick")} still waiting for a grade.`);

  if (!facts.recap) add("unknown", "The weekly recap could not be checked.");
  else if (facts.recap.sent) add("ok", "The weekly recap went out.");
  else if (facts.recap.scheduled) add("look", "The weekly recap is waiting on results.");
  else if (facts.games && facts.games.kickedOff > 0) add("look", "No weekly recap was planned.");

  if (!facts.incidents) add("unknown", "Watchdog incidents could not be read.");
  else if (facts.incidents.open > 0) add("look", `${plural(facts.incidents.open, "incident")} still open.`);
  else if (facts.incidents.openedThisWeek > 0) add("ok", `${plural(facts.incidents.openedThisWeek, "incident")} this week, all resolved.`);
  else add("ok", "No incidents this week.");

  if (facts.warnings === null) add("unknown", "Warnings could not be read.");
  else if (facts.warnings > 0) add("ok", `${plural(facts.warnings, "small problem")} worked around without stopping.`);

  if (facts.credits === null) add("unknown", "Odds credits left could not be read.");
  else add(facts.credits < 50 ? "look" : "ok", `${facts.credits} odds credits left this month.`);

  if (facts.next) add(facts.next.games > 0 ? "ok" : "look", facts.next.games > 0 ? `${facts.next.name}: ${plural(facts.next.games, "game")} loaded${facts.next.firstKickoff ? `, first kickoff ${facts.next.firstKickoff}` : ""}.` : `${facts.next.name} has no games loaded yet.`);

  // Free limits (autopilot 4): every account past 80% named; left out when the note was built without them.
  if (facts.limits === null) add("unknown", "Free limits could not be read.");
  else if (facts.limits && !facts.limits.length) add("ok", "Every free limit is under 80%.");
  else if (facts.limits) for (const account of facts.limits) add("look", `${account.service} ${account.metric.toLowerCase()} at ${account.percent}% of the free limit.`);

  // Decisions waiting on the Commissioner (autopilot 5): each kind named with where to settle it; left out when the note was built without them.
  if (facts.decisions === null) add("unknown", "Decisions waiting for you could not be read.");
  else if (facts.decisions) {
    const { corrections, bowlChanges, scheduleReviews } = facts.decisions;
    if (corrections) add("look", `${plural(corrections, "score correction")} from ESPN waiting: Apply or Keep as is on Game day.`);
    if (bowlChanges) add("look", `${plural(bowlChanges, "Bowl change")} waiting under Bowl Pool → Fix a bowl.`);
    if (scheduleReviews) add("look", `${plural(scheduleReviews, "NFL schedule change")} held for your review.`);
    if (!corrections && !bowlChanges && !scheduleReviews) add("ok", "Nothing is waiting for your decision.");
  }

  const looks = rows.filter((row) => row.mark === "look").length;
  const unknowns = rows.filter((row) => row.mark === "unknown").length;
  const verdict = looks ? `${plural(looks, "thing")} to look at` : unknowns ? `Mostly good: ${plural(unknowns, "part")} could not be checked` : "All good";
  const marks = { ok: "✓", look: "!", unknown: "?" };
  const text = rows.map((row) => `${marks[row.mark]} ${row.text}`);
  const pushBody = looks || unknowns
    ? rows.filter((row) => row.mark !== "ok").map((row) => row.text).join(" ")
    : rows.slice(0, 3).map((row) => row.text).join(" ");
  return { verdict, looks, unknowns, rows, text, pushBody };
}
