import { easternParts } from "./eastern-time.js";
import { dateFormat } from "./date-format.js";

/**
 * Autopilot 3 (owner, 2026-12-02, "continue"): the season readiness, opening-week checklist and launch preflight run by themselves the week
 * before the first line lock and send the Commissioner one result. The checks are the opening-week checklist's (which already folds in the
 * other two); the rules here are pure (when it is due, what the note says); the watchdog runs it and sends it.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** The first run: a week before Week 1's first line lock. */
const FIRST_RUN_BEFORE_MS = 7 * DAY_MS;

/** The follow-up, only when the first run found something to fix: a day before the first lock. */
const FOLLOW_UP_BEFORE_MS = DAY_MS;

/** How often the watchdog looks for the first lock (August and September only), so the five-minute runs stay cheap. */
export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/** Whether the date is in the stretch where a first lock can be near (Eastern August and September). @param {Date} now */
export function openingSeason(now) {
  const { month } = easternParts(now);
  return month === 8 || month === 9;
}

/** Whether the watchdog should look again. @param {string | null | undefined} lastCheckedAt @param {Date} now */
export function openingCheckDue(lastCheckedAt, now) {
  const last = lastCheckedAt ? Date.parse(lastCheckedAt) : NaN;
  return !Number.isFinite(last) || now.getTime() - last >= CHECK_EVERY_MS;
}

/**
 * Week 1's first line lock: the earliest lock of a playable game in the first regular-season week, or null when there is none yet.
 * @param {Array<{id: string, display_name?: string, display_order?: number, period_type: string}>} periods
 * @param {Array<{scoring_period_id: string, line_lock_at?: string | null, status?: string}>} games
 */
export function firstLockAt(periods, games) {
  const weekOne = periods.find((period) => period.period_type === "regular" && period.display_order === 1)
    ?? periods.find((period) => period.period_type === "regular" && /^week 1$/i.test(period.display_name ?? ""));
  if (!weekOne) return null;
  const locks = games
    .filter((game) => game.scoring_period_id === weekOne.id && game.line_lock_at && !["cancelled", "postponed"].includes(game.status ?? ""))
    .map((game) => Date.parse(/** @type {string} */ (game.line_lock_at)))
    .filter(Number.isFinite);
  return locks.length ? new Date(Math.min(...locks)) : null;
}

/**
 * Which run is due now, if any: "first" from a week before the first lock, "follow-up" from a day before it when the first run found
 * something to fix. Nothing once the first lock has passed, and each run at most once a season.
 * @param {{ firstLock: Date | null, now: Date, season: number, previous?: { season?: number, sent?: string[], status?: string } | null }} input
 * @returns {"first" | "follow-up" | null}
 */
export function openingRunDue({ firstLock, now, season, previous }) {
  if (!firstLock) return null;
  const left = firstLock.getTime() - now.getTime();
  if (left <= 0) return null;
  const sent = previous?.season === season ? previous.sent ?? [] : [];
  if (left <= FOLLOW_UP_BEFORE_MS && sent.includes("first") && !sent.includes("follow-up") && previous?.status !== "ready") return "follow-up";
  if (left <= FIRST_RUN_BEFORE_MS && !sent.includes("first")) return "first";
  return null;
}

const MARK = { ready: "✓", setup: "?", attention: "!" };

/** The lock time in plain Eastern words. @param {Date} value */
function when(value) {
  return dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(value);
}

/**
 * The note: one verdict, then each check with a tick, a question mark (not set up yet) or an exclamation mark (fix this).
 * @param {{ status: string, checks: Array<{ label: string, detail: string, state: string }> }} result @param {Date} firstLock
 * @param {{ followUp?: boolean, automationAvailable?: boolean }} [options]
 */
export function composeOpeningReadiness(result, firstLock, options = {}) {
  const fix = result.checks.filter((check) => check.state === "attention");
  const verdict = result.status === "ready"
    ? "Ready for Week 1"
    : fix.length
      ? `${fix.length} thing${fix.length === 1 ? "" : "s"} to fix before Week 1`
      : "Week 1 is not fully set up yet";
  const lines = [
    `The first line lock is ${when(firstLock)} ET.${options.followUp ? " This is the day-before check." : ""}`,
    ...result.checks.map((check) => `${MARK[/** @type {keyof typeof MARK} */ (check.state)] ?? "?"} ${check.label}: ${check.detail}`),
    ...(options.automationAvailable === false ? ["? The launch preflight could not be read; run it from Season on the Commissioner Desk."] : []),
    "Season on the Commissioner Desk has the full checklist.",
  ];
  const pushBody = result.status === "ready"
    ? `Every Week 1 check passed. First lock ${when(firstLock)} ET.`
    : `${fix.length ? fix.map((check) => check.label).join(" · ") : "Some checks are not set up"}. Season has the details.`;
  return { verdict, lines, pushBody };
}
