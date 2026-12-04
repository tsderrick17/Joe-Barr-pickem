import { detailsFor, providerRequestCost } from "./provider-efficiency.js";
import { getLineLock } from "./schedule-time.js";
import { dateFormat } from "./date-format.js";
import { SCORE_RETRY_MINUTES } from "./score-retry-ladder.js";
import { FIRST_SCORE_CHECK_DELAY_MINUTES } from "./score-window.js";
import { chooseScoreTier, LINE_NEED_CUSHION_CREDITS, SCORE_TIER_SCHEDULES } from "./score-polling-tier.js";

/**
 * @typedef {import("./provider-efficiency.js").ProviderRun} ProviderRun
 * @typedef {{ kickoff_at?: string, kickoffAt?: string, finalized_at?: string | null, line_lock_at?: string | null, lineLockAt?: string | null }} ScheduledGame
 * @typedef {{ kickoff_at: string, finalized_at?: string | null, status?: string | null }} PlayedGame
 * @typedef {{ slateStartedAt: string, creditsPerGame?: number | null, settledGames: number, credits: number }} SlatePoint
 */

const SLATE_GROUP_GAP = 30 * 60000;
/**
 * @param {Date} value
 * @param {string} timeZone
 */
function dateKeyInZone(value, timeZone) {
  const parts = dateFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
/**
 * @param {unknown} value
 * @returns {number | null}
 */
function reported(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

/**
 * @param {ProviderRun[]} runs
 * @param {number} [fallbackLimit]
 */
export function latestProviderCreditSnapshot(runs, fallbackLimit = 500) {
  let latest = null;
  for (const run of runs) {
    const timestamp = Date.parse(run.completed_at ?? run.started_at);
    if (!Number.isFinite(timestamp)) continue;
    const used = reported(detailsFor(run).requestsUsed);
    const remaining = reported(detailsFor(run).requestsRemaining);
    if (used === null && remaining === null) continue;
    const limit = used !== null && remaining !== null ? used + remaining : fallbackLimit;
    const coherentUsed = used ?? Math.max(0, limit - (remaining ?? 0));
    const coherentRemaining = remaining ?? Math.max(0, limit - coherentUsed);
    if (!latest || timestamp > latest.timestamp) {
      latest = { timestamp, used: coherentUsed, remaining: coherentRemaining, limit };
    }
  }
  return latest ? { ...latest, reportedAt: new Date(latest.timestamp).toISOString() } : null;
}

const HISTORY_DAYS = 15;
const MIN_HISTORY_SLATES = 4;
const PRIOR_FIRST_HOUR_SHARE = 0.9;

/**
 * Share of recent slates whose last game settled inside the first hour of
 * score polling (polling starts FIRST_SCORE_CHECK_DELAY_MINUTES after a slate's last kickoff).
 * It is a 15-day moving average; with too little history the
 * 90% prior stands in.
 * @param {ScheduledGame[]} games
 * @param {Date} [now]
 */
export function firstHourSettleShare(games, now = new Date()) {
  const since = now.getTime() - HISTORY_DAYS * 86400000;
  let settledFast = 0;
  let total = 0;
  for (const slate of scheduleSlates(games)) {
    const kickoffs = slate.games.map((game) => Date.parse(game.kickoff_at ?? game.kickoffAt ?? ""));
    const pollingStart = Math.max(...kickoffs) + FIRST_SCORE_CHECK_DELAY_MINUTES * 60000;
    if (pollingStart < since || pollingStart > now.getTime()) continue;
    const finals = slate.games.map((game) => Date.parse(game.finalized_at ?? ""));
    if (!finals.every(Number.isFinite)) continue;
    total++;
    if (Math.max(...finals) <= pollingStart + 60 * 60000) settledFast++;
  }
  if (total < MIN_HISTORY_SLATES) return { share: PRIOR_FIRST_HOUR_SHARE, slates: total, measured: false };
  return { share: Math.min(0.99, Math.max(0.5, settledFast / total)), slates: total, measured: true };
}

/**
 * @param {number} x
 */
function normalCdf(x) {
  // Abramowitz and Stegun 7.1.26, accurate to about 1e-7.
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(x * x) / 2);
  return 0.5 * (1 + (x >= 0 ? erf : -erf));
}

/**
 * Expected number of checks for a slate that settles inside the first hour when
 * its settle time is normally distributed across that hour (centered, with the
 * hour spanning plus or minus two standard deviations), cut off at the hour.
 * @param {readonly number[]} rungMinutes
 */
function firstHourExpectedChecks(rungMinutes) {
  const total = rungMinutes.reduce((sum, minutes) => sum + minutes, 0);
  const mean = total / 2;
  const deviation = total / 4;
  const low = normalCdf((0 - mean) / deviation);
  const span = normalCdf((total - mean) / deviation) - low;
  let elapsed = 0;
  let expected = 0;
  rungMinutes.forEach((minutes, index) => {
    const before = normalCdf((elapsed - mean) / deviation);
    elapsed += minutes;
    expected += (index + 1) * ((normalCdf((elapsed - mean) / deviation) - before) / span);
  });
  return expected;
}

/**
 * Expected provider score checks for one slate given the retry ladder and the first-hour share.
 * The ladder is read as check offsets from the first check: the "first hour" is the windows that start before +60 minutes, the "next
 * hour" the windows that start from +60 up to +120, and the cooldown the one window after those. Which gaps those are depends on the
 * ladder, so they are returned for the forecast text (`nextHourGaps`, `cooldownGap`).
 * @param {readonly number[]} retryMinutes
 * @param {number} firstHourShare
 */
export function expectedScoreChecks(retryMinutes, firstHourShare) {
  let elapsed = 0;
  let firstHour = 0;
  let index = 0;
  while (index < retryMinutes.length && elapsed < 60) { elapsed += retryMinutes[index]; firstHour++; index++; }
  const firstHourRungs = retryMinutes.slice(0, firstHour);
  const nextHourStart = index;
  let nextHour = 0;
  while (index < retryMinutes.length && elapsed < 120) { elapsed += retryMinutes[index]; nextHour++; index++; }
  const nextHourGaps = retryMinutes.slice(nextHourStart, nextHourStart + nextHour);
  // The later rungs are emergencies, so a slate that is still open after the next hour
  // settles on the one cooldown check that follows.
  const cooldown = index < retryMinutes.length ? 1 : 0;
  const cooldownGap = cooldown ? retryMinutes[index] : null;
  const rest = (1 - firstHourShare) / 2;
  const nextHourMean = nextHour ? (nextHour + 1) / 2 : 0;
  return {
    checks: firstHourShare * firstHourExpectedChecks(firstHourRungs) + rest * (firstHour + nextHourMean) + rest * (firstHour + nextHour + cooldown),
    firstHour, nextHour, cooldown, nextHourGaps, cooldownGap,
  };
}

/**
 * "20", "20 and 60", "20, 60 and 120": the distinct gaps of a stretch of the ladder, for a sentence.
 * @param {readonly number[]} gaps
 */
function listMinutes(gaps) {
  const distinct = [...new Set(gaps)];
  return distinct.length > 1 ? `${distinct.slice(0, -1).join(", ")} and ${distinct.at(-1)}` : String(distinct[0] ?? 0);
}

/**
 * @template {ScheduledGame} G
 * @param {G[]} games
 * @returns {Array<{ firstKickoff: number, games: G[] }>}
 */
function scheduleSlates(games) {
  const sorted = [...games].sort((a, b) => Date.parse(a.kickoff_at ?? a.kickoffAt ?? "") - Date.parse(b.kickoff_at ?? b.kickoffAt ?? ""));
  /** @type {Array<{ firstKickoff: number, games: G[] }>} */
  const groups = [];
  for (const game of sorted) {
    const kickoff = Date.parse(game.kickoff_at ?? game.kickoffAt ?? "");
    if (!Number.isFinite(kickoff)) continue;
    const group = groups.at(-1);
    if (!group || kickoff - group.firstKickoff > SLATE_GROUP_GAP) groups.push({ firstKickoff: kickoff, games: [game] });
    else group.games.push(game);
  }
  return groups;
}

/**
 * @param {ProviderRun[]} runs
 * @param {Date} [now]
 * @param {ScheduledGame[]} [games]
 * @param {readonly number[]} [retryMinutes]
 * @param {string[]} [regularSeasonGameDates]
 */
export function monthlyCreditSeries(runs, now = new Date(), games = [], retryMinutes = SCORE_RETRY_MINUTES, regularSeasonGameDates = []) {
  const timeZone = "America/New_York";
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const todayIndex = now.getUTCDate() - 1;
  const todayKey = new Date(start + todayIndex * 86400000).toISOString().slice(0, 10);
  const allDays = Array.from({ length: daysInMonth }, (_, index) => ({
    date: new Date(start + index * 86400000).toISOString(), credits: 0, cumulative: 0,
    scores: 0, lines: 0, other: 0, estimatedCalls: 0,
    forecast: 0, forecastCumulative: /** @type {number | null} */ (null), usedCumulative: 0, forecastScores: 0, forecastLines: 0, forecastOther: 0, forecastGames: 0, forecastSlates: 0, forecastRefreshes: 0, forecastLockFetches: 0,
  }));
  const daysByKey = new Map(allDays.map((day) => [day.date.slice(0, 10), day]));
  for (const run of runs) {
    const timestamp = Date.parse(run.completed_at ?? run.started_at);
    if (timestamp < start || timestamp > now.getTime() || !Number.isFinite(timestamp)) continue;
    const day = allDays[Math.floor((timestamp - start) / 86400000)];
    const cost = providerRequestCost(run);
    day.credits += cost;
    const isLineRun = run.job_type === "line_locks" || run.job_type === "odds";
    day[run.job_type === "scores" ? "scores" : isLineRun ? "lines" : "other"] += cost;
    if (cost > 0 && reported(detailsFor(run).requestsLast) === null) day.estimatedCalls++;
  }
  let cumulative = 0;
  for (const day of allDays) { cumulative += day.credits; day.cumulative = cumulative; }
  const paidRuns = (/** @type {(run: ProviderRun) => boolean} */ kind) => {
    const all = runs.filter((run) => kind(run) && providerRequestCost(run) > 0);
    const thisMonth = all.filter((run) => Date.parse(run.completed_at ?? run.started_at) >= start);
    return thisMonth.length ? thisMonth : all;
  };
  const averageCost = (/** @type {ProviderRun[]} */ list, /** @type {number} */ fallback) => list.length ? list.reduce((sum, run) => sum + providerRequestCost(run), 0) / list.length : fallback;
  const scoreCostPerCall = averageCost(paidRuns((run) => run.job_type === "scores"), 2);
  const lineCostPerCall = averageCost(paidRuns((run) => run.job_type === "line_locks" || run.job_type === "odds"), 1);
  const settle = firstHourSettleShare(games, now);
  const expected = expectedScoreChecks(retryMinutes, settle.share);
  const expectedChecks = expected.checks;
  const monthEnd = start + daysInMonth * 86400000;
  for (const slate of scheduleSlates(games)) {
    const kickoff = slate.firstKickoff;
    if (kickoff >= monthEnd || kickoff <= now.getTime()) continue;
    // Forecasts are grouped by the user's Eastern game day so late Sunday
    // kickoffs do not appear as Monday slates in the chart.
    const day = daysByKey.get(dateKeyInZone(new Date(kickoff), timeZone));
    if (!day) continue;
    day.forecastGames += slate.games.length;
    day.forecastSlates += 1;
  }
  // Line requests: the 7 AM Eastern pre-lock refresh runs every day, and each
  // distinct lock moment makes one lock-time fetch on the Eastern day it falls
  // on (6 PM the day before for early games, 8 AM on game day for the rest).
  const lockMoments = new Set();
  for (const game of games) {
    const kickoff = Date.parse(game.kickoff_at ?? game.kickoffAt ?? "");
    if (!Number.isFinite(kickoff) || kickoff <= now.getTime()) continue;
    const lockAt = Date.parse(game.line_lock_at ?? game.lineLockAt ?? getLineLock(new Date(kickoff)).lineLockAt);
    if (!Number.isFinite(lockAt) || lockAt <= now.getTime() || lockAt >= monthEnd) continue;
    lockMoments.add(Math.floor(lockAt / 60000));
  }
  for (const minute of lockMoments) {
    const day = daysByKey.get(dateKeyInZone(new Date(minute * 60000), timeZone));
    if (day) day.forecastLockFetches += 1;
  }
  const todayRefreshPending = Number(dateFormat("en-US", { timeZone, hour: "numeric", hour12: false }).format(now)) < 7;
  for (const day of allDays) {
    const key = day.date.slice(0, 10);
    if (key > todayKey || (key === todayKey && todayRefreshPending)) day.forecastRefreshes = 1;
    day.forecastLines = (day.forecastRefreshes + day.forecastLockFetches) * lineCostPerCall;
  }
  // The forecast is a full-operations forecast: every remaining slate is priced on the Normal schedule, whatever the low-balance rule would do
  // (the owner wants to see what the month costs when nothing is held back). Only the tier plan below reacts to a low balance.
  for (const day of allDays) day.forecastScores = day.forecastSlates * expectedChecks * scoreCostPerCall;
  const provider = latestProviderCreditSnapshot(runs);
  const reportedThisMonth = provider !== null && provider.timestamp >= start && provider.timestamp <= now.getTime();
  const providerLimit = provider?.limit ?? 500;
  const checksByTier = {
    normal: expectedChecks,
    lean: expectedScoreChecks(SCORE_TIER_SCHEDULES.lean.gapMinutes, settle.share).checks,
    minimal: expectedScoreChecks(SCORE_TIER_SCHEDULES.minimal.gapMinutes, settle.share).checks,
  };
  const futureDays = allDays.filter((day) => day.date.slice(0, 10) >= todayKey);
  // Which schedule the score worker is on right now, from what is used and what the rest of the month needs on each lighter schedule.
  const usedNow = reportedThisMonth ? provider.used : cumulative;
  const slatesLeft = futureDays.reduce((sum, day) => sum + day.forecastSlates, 0);
  const tierPlan = {
    ...chooseScoreTier({
      usedCredits: usedNow,
      remainingCredits: Math.max(0, providerLimit - usedNow),
      lineNeedCredits: futureDays.reduce((sum, day) => sum + day.forecastLines, 0) + LINE_NEED_CUSHION_CREDITS,
      leanNeedCredits: slatesLeft * checksByTier.lean * scoreCostPerCall,
      minimalNeedCredits: slatesLeft * checksByTier.minimal * scoreCostPerCall,
      gameDaysLeft: futureDays.filter((day) => day.forecastSlates > 0).length,
    }),
    reportedThisMonth,
  };
  for (const day of allDays) day.forecast = Math.round(day.forecastScores + day.forecastLines + day.forecastOther);
  // The provider's own count is the truth when it reported this month; our per-day costs are partly estimates. The running total is scaled so
  // it ends exactly on that count, and the forecast carries on from it, so every figure on the page agrees.
  for (const day of allDays) {
    day.usedCumulative = cumulative > 0 ? Math.round((day.cumulative * usedNow) / cumulative) : (day.date.slice(0, 10) >= todayKey ? usedNow : 0);
  }
  let forecastCumulative = usedNow;
  for (const day of allDays) {
    if (day.date.slice(0, 10) < todayKey) continue;
    forecastCumulative += day.forecast;
    day.forecastCumulative = Math.round(forecastCumulative);
  }
  const forecastCredits = Math.round(allDays.reduce((sum, day) => sum + day.forecast, 0));
  const days = allDays.slice(0, todayIndex + 1);
  const regularSundayKeys = [...new Set(regularSeasonGameDates
    .map((value) => dateKeyInZone(new Date(value), timeZone))
    .filter((key) => new Date(`${key}T12:00:00Z`).getUTCDay() === 0 && key <= dateKeyInZone(now, timeZone)))];
  const sundayCredits = new Map(regularSundayKeys.map((key) => [key, 0]));
  for (const run of runs) {
    const timestamp = Date.parse(run.completed_at ?? run.started_at);
    if (!Number.isFinite(timestamp)) continue;
    const key = dateKeyInZone(new Date(timestamp), timeZone);
    if (sundayCredits.has(key)) sundayCredits.set(key, (sundayCredits.get(key) ?? 0) + providerRequestCost(run));
  }
  const sundayAverageCredits = regularSundayKeys.length
    ? Math.round((regularSundayKeys.reduce((sum, key) => sum + (sundayCredits.get(key) ?? 0), 0) / regularSundayKeys.length) * 10) / 10
    : null;
  return {
    monthLabel: now.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }),
    forecastCredits, forecastTotal: Math.round(usedNow + forecastCredits), usedCredits: usedNow,
    forecastFrom: allDays.find((day) => day.forecastCumulative !== null)?.date ?? null,
    forecastAssumptions: `Each future score slate uses ${Math.round(expectedChecks * 10) / 10} expected provider checks: ${Math.round(settle.share * 100)}% of slates settle in the first hour (${settle.measured ? `${HISTORY_DAYS}-day average over ${settle.slates} slates` : "90% starting estimate until there is enough history"}), then half of the rest across the next ${expected.nextHour} checks (${listMinutes(expected.nextHourGaps)}-minute gaps) and half on the one later check. Line requests: one 7 AM pre-lock refresh every day plus one fetch for each distinct lock time, including 6 PM early locks. This is a full-operations forecast on the Normal schedule; a low-credit schedule never changes it.`,
    forecastSettleShare: settle.share, forecastExpectedChecks: expectedChecks, tierPlan,
    days, calendarDays: allDays, trackedCredits: cumulative, reportedUsed: provider?.used ?? null,
    providerLimit: provider?.limit ?? null,
    remaining: provider?.remaining ?? null,
    sundayAverageCredits,
    regularSundaysElapsed: regularSundayKeys.length,
    reportedAt: provider?.reportedAt ?? null,
  };
}

// Old receipts do not identify games. Only unambiguous live polling windows
// can be attributed; overlapping windows are withheld, never counted twice.
/**
 * @param {PlayedGame[]} games
 * @param {ProviderRun[]} runs
 * @param {Date} [now]
 */
export function slateEfficiencySeries(games, runs, now = new Date()) {
  /** @type {Array<{ firstKickoff: number, games: PlayedGame[] }>} */
  const groups = [];
  for (const game of [...games].sort((a, b) => Date.parse(a.kickoff_at) - Date.parse(b.kickoff_at))) {
    const kickoff = Date.parse(game.kickoff_at);
    if (!Number.isFinite(kickoff) || kickoff > now.getTime()) continue;
    const group = groups.at(-1);
    if (!group || kickoff - group.firstKickoff > SLATE_GROUP_GAP) groups.push({ firstKickoff: kickoff, games: [game] });
    else group.games.push(game);
  }
  const slates = groups.map(({ firstKickoff, games: slateGames }) => {
    const slateStartedAt = new Date(firstKickoff).toISOString();
    const latestKickoff = Math.max(...slateGames.map((game) => Date.parse(game.kickoff_at)));
    const complete = slateGames.every((game) => game.finalized_at && (game.status == null || game.status === "final") && Number.isFinite(Date.parse(game.finalized_at)));
    const latencyMinutes = complete
      ? Math.round(slateGames.reduce((total, game) => total + Math.max(0, (Date.parse(game.finalized_at ?? "") - latestKickoff) / 60000), 0) / slateGames.length)
      : null;
    return {
    slateStartedAt, games: slateGames.length, settledGames: complete ? slateGames.length : 0, latencyMinutes, credits: 0, finals: 0, calls: 0, productive: 0,
    ambiguous: false,
    start: Date.parse(slateStartedAt) + FIRST_SCORE_CHECK_DELAY_MINUTES * 60000,
    end: slateGames.every((game) => game.finalized_at)
      ? Math.max(...slateGames.map((game) => Date.parse(game.finalized_at ?? ""))) + 60000
      : Math.min(now.getTime(), Date.parse(slateStartedAt) + 24 * 60 * 60000),
    };
  });
  for (const run of runs) {
    if (run.job_type !== "scores" || providerRequestCost(run) <= 0) continue;
    const timestamp = Date.parse(run.started_at ?? run.completed_at);
    const candidates = slates.filter((slate) => timestamp >= slate.start && timestamp <= slate.end);
    if (candidates.length !== 1) { for (const slate of candidates) slate.ambiguous = true; continue; }
    const slate = candidates[0];
    const finals = reported(detailsFor(run).newFinals ?? detailsFor(run).finalScoresImported) ?? 0;
    slate.credits += providerRequestCost(run); slate.calls++;
    slate.finals += finals; if (finals > 0) slate.productive++;
  }
  return slates.map((slate) => ({
    slateStartedAt: slate.slateStartedAt, games: slate.games, credits: slate.credits,
    finals: slate.finals, calls: slate.calls, settledGames: slate.settledGames, latencyMinutes: slate.latencyMinutes,
    attribution: slate.ambiguous ? "unavailable" : slate.calls ? "estimated" : "no-data",
    creditsPerGame: !slate.ambiguous && slate.calls > 0 && slate.settledGames > 0 ? slate.credits / slate.settledGames : null,
    creditsPerFinal: !slate.ambiguous && slate.finals > 0 ? slate.credits / slate.finals : null,
    productiveRate: !slate.ambiguous && slate.calls > 0 ? 100 * slate.productive / slate.calls : null,
  }));
}

/**
 * Score checks moved to a 5-minute rhythm on the morning of Monday, November 2, 2026 (migration 20261102120000). The provider cost chart's averages
 * count only slates that started on or after midnight Eastern that day, so they measure the polling in force now, not the old schedule.
 */
export const SCORE_POLLING_AVERAGES_SINCE = "2026-11-02T05:00:00.000Z";

/**
 * The slates the averages count: those that started at or after `since` (all of them when there is no date).
 * @template {{ slateStartedAt: string }} T
 * @param {T[]} points
 * @param {string | null | undefined} since
 * @returns {T[]}
 */
export function slatesSince(points, since) {
  const from = since ? Date.parse(since) : NaN;
  return Number.isFinite(from) ? points.filter((point) => Date.parse(point.slateStartedAt) >= from) : points;
}

// The last `days` Eastern calendar dates, including the point's date. Weight by games,
// not by slate, so a single-game Thursday does not count like a Sunday slate.
const easternDayFormatter = dateFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
/**
 * @param {SlatePoint[]} points
 * @param {number} index
 * @param {number} days
 */
function rollingCreditsPerGame(points, index, days) {
  if (points[index]?.creditsPerGame == null) return null;
  const day = (/** @type {string} */ value) => {
    const parts = easternDayFormatter.formatToParts(new Date(value));
    const valueOf = (/** @type {string} */ type) => Number(parts.find((part) => part.type === type)?.value);
    return Date.UTC(valueOf("year"), valueOf("month") - 1, valueOf("day")) / 86400000;
  };
  const lastDay = day(points[index].slateStartedAt);
  const eligible = points.slice(0, index + 1).filter((point) => {
    const age = lastDay - day(point.slateStartedAt);
    return age >= 0 && age < days && point.creditsPerGame !== null && point.creditsPerGame !== undefined && point.settledGames > 0;
  });
  const games = eligible.reduce((sum, point) => sum + point.settledGames, 0);
  return games ? eligible.reduce((sum, point) => sum + point.credits, 0) / games : null;
}

/**
 * @param {SlatePoint[]} points
 * @param {number} index
 */
export const rollingCreditsPerGame15Days = (points, index) => rollingCreditsPerGame(points, index, 15);
/**
 * @param {SlatePoint[]} points
 * @param {number} index
 */
export const rollingCreditsPerGame30Days = (points, index) => rollingCreditsPerGame(points, index, 30);
