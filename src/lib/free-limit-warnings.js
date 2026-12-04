import { easternParts } from "./eastern-time.js";

/**
 * Autopilot 4 (owner, 2026-12-02, "continue with the other stuff"): a warning once at 80% of any free limit, with what is using it. Nothing paid
 * is ever turned on; the warning only says which account is close, so there is time to act. The rules here are pure (which accounts are over,
 * whether one was already warned this month, what the message says); the watchdog reads the accounts and sends it.
 */

/** The share of a free limit that is worth a warning. */
const WARN_SHARE = 0.8;

/** How often the watchdog reads the accounts (some readings call other services, so not on every five-minute run). */
export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * @typedef {{ id: string, service: string, metric: string, used: number | null, limit: number | null, unit: string, period: string }} Account
 * @typedef {{ id: string, service: string, metric: string, used: number, limit: number, unit: string, period: string, percent: number }} OverLimit
 */

/** The accounts at or past 80% of a known free limit, the fullest first. An account with no reading or no known limit is never guessed at.
 * @param {Account[]} accounts @returns {OverLimit[]} */
export function overLimit(accounts) {
  return accounts
    .filter((account) => typeof account.used === "number" && typeof account.limit === "number" && account.limit > 0 && account.used / account.limit >= WARN_SHARE)
    .map((account) => ({ id: account.id, service: account.service, metric: account.metric, used: /** @type {number} */ (account.used), limit: /** @type {number} */ (account.limit), unit: account.unit, period: account.period, percent: Math.floor((/** @type {number} */ (account.used) / /** @type {number} */ (account.limit)) * 100) }))
    .sort((left, right) => right.percent - left.percent);
}

/** The Eastern month a warning belongs to: an account is warned about at most once a month. @param {Date} now */
function warningMonth(now) {
  const parts = easternParts(now);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}`;
}

/** The key that says an account was warned about this month. @param {string} id @param {Date} now */
export const warningKey = (id, now) => `${id}:${warningMonth(now)}`;

/** Whether the accounts are due to be read again. @param {string | null | undefined} lastCheckedAt @param {Date} now */
export function freeLimitsDue(lastCheckedAt, now) {
  const last = lastCheckedAt ? Date.parse(lastCheckedAt) : NaN;
  return !Number.isFinite(last) || now.getTime() - last >= CHECK_EVERY_MS;
}

/**
 * What to warn about now: the accounts over 80% not already warned about this month; and the keys to keep (this month's only, so last month's
 * warnings fall away by themselves).
 * @param {Account[]} accounts @param {string[]} warnedKeys @param {Date} now
 */
export function newWarnings(accounts, warnedKeys, now) {
  const month = warningMonth(now);
  const kept = warnedKeys.filter((key) => key.endsWith(`:${month}`));
  const fresh = overLimit(accounts).filter((account) => !kept.includes(warningKey(account.id, now)));
  return { fresh, keys: [...kept, ...fresh.map((account) => warningKey(account.id, now))] };
}

const amount = (/** @type {number} */ value) => (Number.isInteger(value) ? value.toLocaleString("en-US") : value.toFixed(1));

/** One line for an account over the mark. @param {OverLimit} account */
const limitLine = (account) => `${account.service} ${account.metric.toLowerCase()} at ${account.percent}% of the free limit (${amount(account.used)} of ${amount(account.limit)} ${account.unit}, ${account.period}).`;

/** The warning itself, for the Commissioner's email and phone. @param {OverLimit[]} accounts */
export function composeLimitWarning(accounts) {
  const verdict = accounts.length === 1 ? `${accounts[0].service} is at ${accounts[0].percent}% of its free limit` : `${accounts.length} free limits are past 80%`;
  const lines = [...accounts.map(limitLine), "Nothing paid is turned on. Free limits on the Commissioner Desk shows what is using each one."];
  return { verdict, lines, pushBody: accounts.map((account) => `${account.service} ${account.percent}%`).join(" · ") + ". Free limits has the details." };
}
