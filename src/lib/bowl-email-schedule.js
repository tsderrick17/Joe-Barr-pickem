import { easternDateTimeToUtc } from "./schedule-time.js";
import { easternDateKey as easternDate } from "./eastern-time.js";

/** @param {string} day */
export function bowlDailyRecapAt(day) {
  const [year, month, date] = day.split("-").map(Number);
  return easternDateTimeToUtc(year, month, date + 1, 5).toISOString();
}

/** @param {Array<{ kickoff_at: string }>} games */
export function bowlGamedays(games) {
  return [...new Set(games.map((game) => easternDate(new Date(game.kickoff_at))))].sort();
}

/** @param {string} kickoffAt */
export function unpickedBowlReminderAt(kickoffAt) {
  return new Date(new Date(kickoffAt).getTime() - 3 * 60 * 60 * 1000).toISOString();
}

/**
 * The morning nudge on a Bowl game day: 10 AM Eastern, to players still missing a pick for one of that day's games. A day whose first game
 * kicks off by 1 PM Eastern needs none: that game's own pick-due reminder (3 hours before) already lands that morning.
 * @param {string} day Eastern date, YYYY-MM-DD
 * @param {string[]} kickoffs the day's announced kickoff times
 * @returns {string | null}
 */
export function bowlMorningReminderAt(day, kickoffs) {
  if (!kickoffs.length) return null;
  const [year, month, date] = day.split("-").map(Number);
  const first = Math.min(...kickoffs.map((kickoff) => new Date(kickoff).getTime()));
  if (first <= easternDateTimeToUtc(year, month, date, 13).getTime()) return null;
  return easternDateTimeToUtc(year, month, date, 10).toISOString();
}

/**
 * Who a Bowl pick reminder goes to: the entries missing a pick for at least one of its games still open (scheduled, not yet kicked off).
 * A game's own reminder names one game; the morning nudge names the day's.
 * @template {{ id: string }} Entry
 * @param {Entry[]} entries
 * @param {Array<{ id: string, kickoff_at: string, status: string }>} games the reminder's games
 * @param {Array<{ entry_id: string, game_id: string }>} picks
 * @param {Date} now
 * @returns {Entry[]}
 */
export function entriesStillToPick(entries, games, picks, now) {
  const open = new Set(games.filter((game) => game.status === "scheduled" && new Date(game.kickoff_at) > now).map((game) => game.id));
  /** @type {Map<string, number>} */
  const made = new Map();
  for (const pick of picks) if (open.has(pick.game_id)) made.set(pick.entry_id, (made.get(pick.entry_id) ?? 0) + 1);
  return entries.filter((entry) => (made.get(entry.id) ?? 0) < open.size);
}

/**
 * The morning nudge's words: the day's bowls by name.
 * @param {Array<string | null | undefined>} names
 */
export function bowlMorningReminderBody(names) {
  const named = names.filter(Boolean);
  const list = named.length > 1 ? `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}` : named[0];
  return list ? `Today: ${list}. You still have a Bowl Pool pick to make before kickoff.` : "You still have a Bowl Pool pick to make before today's kickoffs.";
}
