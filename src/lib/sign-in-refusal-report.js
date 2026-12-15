// @ts-check

const DAY_MS = 24 * 60 * 60_000;

/**
 * What a phone reports with a PIN sign-in about the last time the app turned its saved sign-in down (see auth-session.ts): a short fixed
 * code for why, the page, and when, at most a day old. Anything else in the request is ignored, and nothing about a token is ever sent.
 * @param {unknown} raw
 * @param {number} now
 * @returns {{ why: string, page: string | null, at: string } | null}
 */
export function refusalReport(raw, now) {
  if (!raw || typeof raw !== "object") return null;
  const { why, page, at } = /** @type {{ why?: unknown, page?: unknown, at?: unknown }} */ (raw);
  if (typeof why !== "string" || !/^[a-z][a-z0-9:_-]{0,59}$/.test(why)) return null;
  const when = typeof at === "string" ? Date.parse(at) : Number.NaN;
  if (!Number.isFinite(when) || when > now + 60_000 || now - when > DAY_MS) return null;
  const where = typeof page === "string" && /^\/[A-Za-z0-9/_-]{0,60}$/.test(page) ? page : null;
  return { why, page: where, at: new Date(when).toISOString() };
}
