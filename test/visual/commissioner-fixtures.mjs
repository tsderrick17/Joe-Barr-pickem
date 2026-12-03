/**
 * Fixed sample data for the Commissioner desk screenshot baseline: the
 * operations overview, grading workspace, game-day, Bowl Pool, system and
 * season-setup panels, plus the Players and Reminders pages. Fictional names;
 * nothing here comes from or goes to a real database.
 */
import { chooseScoreTier } from "../../src/lib/score-polling-tier.js";

export const NOW = "2026-10-04T18:30:00Z";
const T = (hoursAgo) => new Date(Date.parse(NOW) - hoursAgo * 3_600_000).toISOString();
const IN = (hours) => new Date(Date.parse(NOW) + hours * 3_600_000).toISOString();

const STAGES = (states) => [
  ["schedule", "Schedule loaded"], ["selections", "Selections open"], ["lines", "Lines locked"], ["scores", "Scores syncing"], ["results", "Results graded"], ["handoff", "Week handed off"],
].map(([id, label], index) => ({ id, label, state: states[index], detail: `${label}: sample detail line.`, next: `Next step for ${label.toLowerCase()}.` }));

function operationsMap(state) {
  if (state === "attention") return { checkedAt: NOW, overall: "attention", headline: "One item needs your attention", summary: "A score sync failed twice; a retry is scheduled.", currentStageId: "scores", openIncidentCount: 1, providerAllowance: 412, providerCreditSnapshot: { used: 88, remaining: 412, limit: 500, reportedAt: T(2) }, release: "sample-release", stages: STAGES(["complete", "complete", "complete", "attention", "waiting", "waiting"]) };
  if (state === "quiet") return { checkedAt: NOW, overall: "healthy", headline: "Nothing scheduled right now", summary: "The next week opens Wednesday.", currentStageId: "handoff", openIncidentCount: 0, providerAllowance: 490, providerCreditSnapshot: { used: 10, remaining: 490, limit: 500, reportedAt: T(30) }, release: "sample-release", stages: STAGES(["complete", "complete", "complete", "complete", "complete", "complete"]) };
  return { checkedAt: NOW, overall: "healthy", headline: "Game day is running smoothly", summary: "Lines are locked and scores are syncing.", currentStageId: "scores", openIncidentCount: 0, providerAllowance: 412, providerCreditSnapshot: { used: 88, remaining: 412, limit: 500, reportedAt: T(1) }, release: "sample-release", stages: STAGES(["complete", "complete", "complete", "active", "waiting", "waiting"]) };
}

const DAYS = Array.from({ length: 30 }, (_, index) => {
  const date = `2026-10-${String(index + 1).padStart(2, "0")}`;
  const credits = index % 7 === 6 ? 14 : index % 7 === 0 ? 3 : 1;
  return { date, credits, cumulative: 0, scores: Math.floor(credits * 0.6), lines: Math.floor(credits * 0.3), other: credits - Math.floor(credits * 0.6) - Math.floor(credits * 0.3), estimatedCalls: credits };
}).map((day, index, all) => ({ ...day, cumulative: all.slice(0, index + 1).reduce((sum, item) => sum + item.credits, 0) })).map((day) => ({ ...day, usedCumulative: day.cumulative }));

// The score-checking line on the Performance tab, for each tier: the rule's own sentence for sample numbers (4 game days left, 12 credits of lines).
const TIER_NEEDS = { lineNeedCredits: 12, leanNeedCredits: 41, minimalNeedCredits: 27, gameDaysLeft: 4 };
const TIER_PLANS = {
  normal: chooseScoreTier({ usedCredits: 88, remainingCredits: 412, ...TIER_NEEDS }),
  lean: chooseScoreTier({ usedCredits: 441, remainingCredits: 59, ...TIER_NEEDS }),
  minimal: chooseScoreTier({ usedCredits: 456, remainingCredits: 44, ...TIER_NEEDS }),
  paused: chooseScoreTier({ usedCredits: 489, remainingCredits: 11, ...TIER_NEEDS }),
};
const tierPlanFor = (state) => TIER_PLANS[state] ?? TIER_PLANS.normal;

const CREDIT_USAGE = {
  monthLabel: "Oct 2026", trackedCredits: 88, usedCredits: 88, forecastCredits: 190, forecastTotal: 278, forecastFrom: "2026-10-05", forecastAssumptions: "Sample forecast assumptions.",
  reportedUsed: 88, providerLimit: 500, sundayAverageCredits: 14, regularSundaysElapsed: 1, remaining: 412, reportedAt: T(1),
  days: DAYS.slice(0, 4),
  calendarDays: DAYS.map((day) => ({ ...day, forecast: 0, forecastCumulative: null, forecastScores: 0, forecastLines: 0, forecastOther: 0, forecastGames: 0, forecastSlates: 0 })),
};

const GAMES = [
  ["g1", "IND", "WAS", "Indianapolis Colts", "Washington Commanders", "final", "24-19", false, 0],
  ["g2", "LAR", "PHI", "Los Angeles Rams", "Philadelphia Eagles", "live", "14-10", false, 0],
  ["g3", "CIN", "JAX", "Cincinnati Bengals", "Jacksonville Jaguars", "live", "7-3", false, 0],
  ["g4", "GB", "TB", "Green Bay Packers", "Tampa Bay Buccaneers", "scheduled", null, false, 0],
  ["g5", "HOU", "DAL", "Houston Texans", "Dallas Cowboys", "scheduled", null, false, 0],
].map(([id, away, home, awayName, homeName, status, score, needsAttention], index) => ({
  id, away, home, awayName, homeName, kickoffAt: IN(index - 2), finalizedAt: status === "final" ? T(1) : null, status, state: status, score, needsAttention,
  picks: { total: 8, pending: status === "final" ? 0 : 8, graded: status === "final" ? 8 : 0, visible: status !== "scheduled" }, survivor: { total: 4, pending: status === "final" ? 0 : 4 },
}));

function dashboard(state) {
  const attention = state === "attention";
  const quiet = state === "quiet";
  const games = quiet ? GAMES.map((game) => ({ ...game, status: "final", state: "final", finalizedAt: T(30), score: "21-17", picks: { total: 8, pending: 0, graded: 8, visible: true }, survivor: { total: 4, pending: 0 } })) : GAMES.map((game, index) => (attention && index === 0 ? { ...game, needsAttention: true, status: "final", state: "awaiting grade" } : game));
  return {
    checkedAt: NOW, creditUsage: { ...CREDIT_USAGE, tierPlan: tierPlanFor(state) }, ladderCoverage: { since: T(200), runs: 40 },
    ladderSummary: [5, 5, 5, 5, 5, 5, 5, 10, 10, 20, 20, 20, 60, 120, 240, 0].map((windowMinutes, index) => { const newFinals = [16, 17, 12, 2, 1, 0, 0, 3, 1, 0, 0, 0, 1, 0, 0, 1][index]; return { rung: index + 1, windowMinutes, newFinals, pickedUp: newFinals, percentage: newFinals * 2, newFinalsPercentage: newFinals * 2 }; }),
    status: attention ? "attention" : "healthy",
    periods: [{ id: "p5", displayName: "Week 5", status: quiet ? "complete" : "active", type: "regular" }, { id: "p4", displayName: "Week 4", status: "complete", type: "regular" }],
    period: { id: "p5", displayName: "Week 5", type: "regular", status: quiet ? "complete" : "active" },
    metrics: {
      games: 5, live: quiet ? 0 : 2, settled: quiet ? 5 : 1, awaitingGrade: attention ? 1 : 0, gradeEligibleGames: quiet ? 5 : 1, gradeCompleteGames: quiet ? 5 : attention ? 0 : 1, pendingGradeGames: attention ? 1 : 0, attention: attention ? 2 : 0, activePlayers: 8,
      lastScoreSyncAt: attention ? T(3) : T(0.1), lastScoreSyncAgeMinutes: attention ? 180 : 6, latestScoreSyncStatus: attention ? "failed" : "success", providerAllowance: 455,
      pickOutcomes: { win: 14, loss: 10, void: 0, pending: quiet ? 0 : 16 }, survivorEntries: quiet ? { active: 0, eliminated: 10, complete: 1 } : { active: 5, eliminated: 3, complete: 0 },
      reminders: { scheduled: quiet ? 2 : 4, sending: 0, sent: 12, cancelled: 1, test: 0 },
      efficiency: { totalCredits: 88, scoreCredits: 52, spreadCredits: 36, finalizedGames: 40, creditsPerFinal: 2.2, productiveRate: 0.74, trend: "improving", averagesSince: T(24 * 7 * 5), history: [3, 2.6, 2.4, 2.2].map((value, index) => ({ slateStartedAt: T(24 * 7 * (4 - index)), creditsPerFinal: value, creditsPerGame: value - 0.3, latencyMinutes: 12 - index, settledGames: [14, 15, 14, 15][index], productiveRate: 0.7 + index * 0.02, credits: [44, 38, 31, 27][index], finals: 14, games: [14, 15, 14, 15][index], calls: 20, attribution: "sample" })) },
      settlementLatency: { averageMinutes: 11, slowestMinutes: 24, samples: 14, history: [14, 12, 11, 9].map((minutes, index) => ({ label: `Week ${index + 1}`, shortLabel: `W${index + 1}`, minutes })) },
      comparison: { previousPeriod: "Week 4", previousAverageMinutes: 13, deltaMinutes: -2, history: [1, 2, 3, 4].map((week) => ({ id: `w${week}`, label: `Week ${week}`, shortLabel: `W${week}`, averageMinutes: 14 - week, samples: 14 })) },
      readiness: { scheduleLoaded: true, linesLocked: 5, lineTotal: 5, nextKickoffAt: quiet ? IN(60) : IN(3), nextLineLockAt: quiet ? IN(52) : null },
    },
    games,
    attention: attention ? [{ id: "a1", severity: "warning", title: "Score sync failed", detail: "The last two score checks failed; a retry is scheduled." }, { id: "a2", severity: "info", title: "Final awaiting grade", detail: "IND at WAS is final and waiting to be graded." }] : [],
    audit: Array.from({ length: 6 }, (_, index) => ({ id: `e${index}`, action: ["final_score_imported", "lines_locked", "picks_graded"][index % 3], entityType: "game", details: {}, createdAt: T(index + 1) })),
    workerRuns: [{ jobType: "scores", status: attention ? "failed" : "success", startedAt: T(attention ? 3 : 0.1), completedAt: T(attention ? 3 : 0.1), error: attention ? "Provider timed out" : null }, { jobType: "line_lock", status: "success", startedAt: T(10), completedAt: T(10), error: null }],
    cadence: { firstCheckMinutesAfterKickoff: 175, cronIntervalMinutes: 5, regularRetryMinutes: [5, 5, 5, 5, 5, 5, 5, 10, 10, 20, 20, 20, 60, 120, 240], playoffRetryMinutes: [5, 5, 5, 5, 5, 5, 5, 10, 10, 20, 20, 20, 60, 120, 240], note: "Sample cadence note." },
    scorePolls: Array.from({ length: 4 }, (_, index) => ({ startedAt: T(index + 1), completedAt: T(index + 1), status: "success", eligibleGames: 3, completedGamesFound: 1, finalScoresImported: 1, newFinals: 1, requestsLast: 1, pollingMode: "regular", quotaProtected: false })),
    incidents: attention ? [{ id: "i1", title: "Score provider timeouts", severity: "warning", detectedAt: T(3), lastSeenAt: T(0.2), resolvedAt: null }, { id: "i0", title: "Late line lock", severity: "info", detectedAt: T(100), lastSeenAt: T(99), resolvedAt: T(98) }] : [{ id: "i0", title: "Late line lock", severity: "info", detectedAt: T(100), lastSeenAt: T(99), resolvedAt: T(98) }],
    reminders: [{ id: "r1", category: "weekly", title: "Week 6 Slate is open", scheduledFor: IN(70), status: "scheduled" }],
  };
}

const WATCHDOG = (state) => ({
  openAlerts: state === "attention" ? [{ id: "w1", severity: "warning", title: "Score sync failing", detail: "Two consecutive provider timeouts.", detected_at: T(3), notified_at: T(2.9), notification_error: null }] : [],
  warnings: state === "attention" ? [
    { id: "n1", job: "bowl_scores", message: "Bowl Pool games ESPN no longer lists.", details: { games: ["Frisco Bowl", "Cure Bowl"] }, occurrences: 14, first_seen_at: T(30), last_seen_at: T(0.2) },
    { id: "n2", job: "bowl_scores", message: "A Bowl Pool line-history snapshot could not be saved.", details: { gameId: "b1" }, occurrences: 1, first_seen_at: T(6), last_seen_at: T(6) },
  ] : [],
  lastRun: { status: "success", completed_at: T(0.1), error_message: null },
});
const HEALTH = (state) => ({
  status: state === "attention" ? "attention" : "healthy", problems: state === "attention" ? ["Score checks have failed twice in a row."] : [],
  latestSuccessfulLocks: { started_at: T(10), completed_at: T(10), status: "success" }, latestSuccessfulScores: { started_at: T(state === "attention" ? 3 : 0.1), completed_at: T(state === "attention" ? 3 : 0.1), status: "success" },
  scoreCandidates: state === "quiet" ? 0 : 2, scoreProviderFailureStreak: state === "attention" ? 2 : 0, scoreProviderRetryAt: state === "attention" ? IN(0.1) : null, scoreCheckStatus: state === "attention" ? "retrying" : state === "quiet" ? "idle" : "scheduled",
  scheduleProviderCircuit: null, scheduleProviderCooldownActive: false, reminderHealth: { overdueScheduled: 0, staleSending: 0, recentEmailFailures: 0 }, providerAllowance: 455, scoreTier: tierPlanFor(state),
  retention: { candidates: 0, cutoff: T(24 * 365) }, criticalWorkers: { healthy: state !== "attention", messages: state === "attention" ? ["The score worker last failed."] : [] },
});
const PREFLIGHT = (state) => ({
  checkedAt: NOW, status: state === "attention" ? "attention" : "healthy",
  checks: [["schedules", "Score sync scheduled", true], ["schedules", "Line lock scheduled", true], ["authorization", "Cron secret accepted", true], ["providers", "Odds provider reachable", state !== "attention"], ["alerts", "Commissioner alert email set", true]]
    .map(([group, label, passed], index) => ({ check_id: `c${index}`, label, passed, detail: passed ? "OK" : "Needs a look", group })),
});
const CAPACITY = {
  checkedAt: NOW,
  accounts: [
    { id: "odds", service: "odds-api", metric: "Credits", used: 88, limit: 500, unit: "credits", period: "month", observedAt: T(1), detail: "Sample provider allowance.", connection: "live" },
    { id: "brevo", service: "brevo", metric: "Emails today", used: 12, limit: 300, unit: "emails", period: "day", observedAt: T(1), detail: "Sample email allowance.", connection: "estimated" },
    { id: "supabase", service: "supabase", metric: "Database", used: 90, limit: 500, unit: "MB", period: "total", observedAt: T(2), detail: "Sample database size.", connection: "live" },
    { id: "vercel", service: "vercel", metric: "Function CPU", used: null, limit: null, unit: "hours", period: "month", observedAt: null, detail: "Not connected.", connection: "awaiting_connection" },
  ],
  storageTables: [["picks", 4_200_000, 120_000], ["games", 2_100_000, 3_000], ["audit_log", 1_400_000, 41_000]].map(([relation_name, total_bytes, estimated_rows]) => ({ relation_name, total_bytes, table_bytes: Math.round(total_bytes * 0.7), index_bytes: Math.round(total_bytes * 0.3), estimated_rows })),
};
const BOWL_READINESS = (state) => ({ checkedAt: NOW, seasonYear: 2026, playerVisibleAt: "2026-11-30T05:00:00Z", firstKickoffAt: "2026-12-19T18:00:00Z", games: 42, missingTeams: state === "attention" ? 2 : 0, missingLines: state === "attention" ? 5 : 0, nextKickoffAt: "2026-12-19T18:00:00Z", openScheduleChanges: state === "attention" ? 2 : 0, cronHealth: "healthy", lockedGames: 0, integrity: { healthy: true, problems: [] }, settlement: { healthy: true, problems: [] } });
// The real shape of the exceptions answer: games that can still be recorded, the ones already recorded, and schedule changes awaiting review.
const BOWL_RECORDABLE = [{ id: "b1", bowlName: "Frisco Bowl", kickoffAt: "2026-12-19T18:00:00Z", status: "scheduled", awayTeam: "Memphis", homeTeam: "Toledo" }, { id: "b2", bowlName: "Cure Bowl", kickoffAt: "2026-12-20T18:00:00Z", status: "scheduled", awayTeam: "Troy", homeTeam: "Buffalo" }];
const BOWL_EXCEPTIONS = (state) => ({
  recordableGames: BOWL_RECORDABLE,
  exceptions: state === "attention" ? [{ id: "b3", bowlName: "Gasparilla Bowl", kickoffAt: "2026-12-21T18:00:00Z", status: "postponed", awayTeam: "Georgia Southern", homeTeam: "Marshall" }, { id: "b4", bowlName: "Salute to Veterans", kickoffAt: "2026-12-23T18:00:00Z", status: "cancelled", awayTeam: "Ohio State", homeTeam: "Oregon" }] : [],
  scheduleChanges: state === "attention" ? [{ id: "s1", game_id: "b1", old_kickoff_at: "2026-12-19T18:00:00Z", new_kickoff_at: "2026-12-19T21:00:00Z", reason: null, detected_at: T(5), bowlName: "Frisco Bowl", oldAway: "Memphis", newAway: "Memphis", oldHome: "Toledo", newHome: "Toledo" }, { id: "s3", game_id: "b2", old_kickoff_at: "2026-12-20T18:00:00Z", new_kickoff_at: "2026-12-20T18:00:00Z", reason: null, detected_at: T(4), bowlName: "Cure Bowl", oldAway: "Troy", newAway: "Troy", oldHome: "Ohio", newHome: "Buffalo" }, { id: "s2", game_id: "b4", bowlName: "Salute to Veterans", old_kickoff_at: "2026-12-23T18:00:00Z", new_kickoff_at: "2026-12-23T18:00:00Z", reason: "Salute to Veterans was cancelled automatically because ESPN lists it as cancelled. 3 picks were voided.", detected_at: T(3) }] : [],
});
// Games whose line locks within a day and still have none (the healthy desk has none to show).
const BOWL_LINES = (state) => ({ games: state === "attention" ? [{ id: "b1", bowlName: "Frisco Bowl", kickoffAt: "2026-12-19T18:00:00Z", lineLockAt: "2026-12-19T13:00:00Z", status: "scheduled", away: { id: "mem", name: "Memphis" }, home: { id: "tol", name: "Toledo" } }, { id: "b5", bowlName: "Quick Lane Bowl", kickoffAt: "2026-12-14T18:00:00Z", lineLockAt: "2026-12-14T13:00:00Z", status: "final", away: { id: "mia", name: "Miami (OH)" }, home: { id: "ohio", name: "Ohio" } }] : [] });
const BOOTSTRAP = { seasonYear: 2026, seasonState: "active", regularPeriods: 18, loadedGames: 272, complete: true, lastRun: { status: "success", completed_at: T(500), error_message: null, details: { outcome: "loaded" } }, turnover: { status: "completed", completed_at: T(900), blockers: [], preserved_counts: { players: 8, seasons: 3 }, deleted_counts: { picks: 0 } } };

// Game day's fix-a-game plate and its last line lock and score check (owner, 2026-11-30: Game day on the control desk).
const GAME_EXCEPTIONS = (state) => (state === "attention"
  ? { exceptions: [{ id: "gx1", awayTeam: "Buffalo Bills", homeTeam: "Cincinnati Bengals", week: "Week 5", kickoffAt: "2026-10-05T00:15:00Z", status: "postponed" }], recordableGames: [{ id: "gx2", awayTeam: "Green Bay Packers", homeTeam: "Tampa Bay Buccaneers", week: "Week 5", kickoffAt: "2026-10-04T19:25:00Z" }], manualFinalGames: [] }
  : { exceptions: [], recordableGames: [], manualFinalGames: [] });
const LAST_LOCK = { latestRun: { status: "success", started_at: T(6), completed_at: T(6), details: { checkedAt: T(6), dueGames: 5, lockedGames: 5, fallbackLocks: 0, pickEmLocks: 0, missingGames: [], providerAvailable: true, requestsRemaining: null, warnings: [] }, error_message: null } };
const LAST_SCORES = { latestRun: { status: "success", started_at: T(0.4), completed_at: T(0.4), details: { eligibleGames: 2, providerChecked: true, finalScoresImported: 1, picksGraded: 8, picksAwaitingLine: 0, warnings: [] }, error_message: null } };

// The Season desk's two read-only checks (owner, 2026-12-02: Season on the control desk): all clear, one later item in the opener rehearsal.
const SEASON_READINESS = { checkedAt: NOW, status: "ready", checks: [
  { id: "active-period", label: "One active scoring period", detail: "Week 5 is the only active week.", state: "pass" },
  { id: "completed-periods", label: "Completed-period continuity", detail: "Weeks 1 to 4 are complete in order.", state: "pass" },
  { id: "game-timing", label: "Game timing and matchups", detail: "Every game has a kickoff and two teams.", state: "pass" },
  { id: "gameweek-pins", label: "Permanent gameweek assignments", detail: "All 272 games are pinned to their week.", state: "pass" },
] };
const OPENING_WEEK = { checkedAt: NOW, status: "ready", checks: [
  { id: "week-one", label: "Week 1 is on the board", detail: "16 games are loaded for Week 1.", state: "ready" },
  { id: "timing", label: "Kickoff and line locks agree", detail: "Every line locks before its kickoff.", state: "ready" },
  { id: "roster", label: "Player access is loaded", detail: "8 active players can sign in.", state: "ready" },
  { id: "automation", label: "Automation is armed", detail: "Every schedule ran on time.", state: "ready" },
] };

/** Everything the desk calls, keyed by the endpoint's path after /api/. */
export function commissionerApi(state) {
  return {
    "admin/operations-map": operationsMap(state),
    "admin/grading-dashboard": dashboard(state),
    "admin/watchdog": WATCHDOG(state),
    "admin/automation-health": HEALTH(state),
    "admin/automation-preflight": PREFLIGHT(state),
    "admin/account-capacity": CAPACITY,
    "admin/pool-stats": POOL_STATS,
    "admin/bowl-pool-readiness": BOWL_READINESS(state),
    "admin/bowl-pool/exceptions": BOWL_EXCEPTIONS(state),
    "admin/bowl-pool/lines": BOWL_LINES(state),
    "admin/season-bootstrap-status": BOOTSTRAP,
    "admin/season-readiness": SEASON_READINESS,
    "admin/opening-week-checklist": OPENING_WEEK,
    "admin/game-exceptions": GAME_EXCEPTIONS(state),
    // A final ESPN changed after grading (autopilot 5): the attention desk shows one waiting, with whose picks it changes.
    "admin/score-corrections": { corrections: state === "attention" ? [{ id: "sc1", gameId: "gx2", matchup: "GB at TB", week: "Week 5", kickoffAt: "2026-10-04T19:25:00Z", saved: "24–20", espn: "24–23", confirmed: true, changes: [{ player: "Connor", pool: "Pick'em", from: "win", to: "loss" }, { player: "Zac", pool: "Pick'em", from: "loss", to: "win" }] }] : [] },
    "admin/schedule-reviews": { reviews: state === "attention" ? [{ id: "sr1", matchup: "DAL at PHI", week: "Week 5", title: "New time after its line locked", change: "Sun, Oct 4, 1:00 PM ET → Mon, Oct 5, 8:15 PM ET." }] : [] },
    "admin/lock-lines": LAST_LOCK,
    "admin/sync-scores": LAST_SCORES,
  };
}

/** What the Players page shows beside each player: the app, notifications, days visited in the last week, and where they were last seen. */
const PLAYER_PRESENCE = {
  p0: { hasApp: true, notificationsOn: true, visitDays: 6, lastSeenOn: "iPhone · Home Screen app" },
  p1: { hasApp: true, notificationsOn: true, visitDays: 5, lastSeenOn: "Android phone · Home Screen app" },
  p2: { hasApp: true, notificationsOn: true, visitDays: 7, lastSeenOn: "Windows computer · Chrome" },
  p3: { hasApp: false, notificationsOn: false, visitDays: 1, lastSeenOn: "iPhone · Safari" },
  p4: { hasApp: false, notificationsOn: false, visitDays: 3, lastSeenOn: "Mac · Safari" },
  p5: { hasApp: false, notificationsOn: false, visitDays: 0, lastSeenOn: "Windows computer · Edge" },
  p6: { hasApp: false, notificationsOn: false, visitDays: 0, lastSeenOn: null },
  p7: { hasApp: false, notificationsOn: false, visitDays: 0, lastSeenOn: null },
};

export const PLAYERS = {
  players: [
    ["p0", "Gary", true, true, true, 0.2], ["p1", "Connor", true, false, true, 2], ["p2", "Tyler", true, true, true, 0.1], ["p3", "Rick", true, false, false, 30],
    ["p4", "Zac", true, false, true, 5], ["p5", "Ron", true, false, true, 70], ["p6", "Al", false, false, false, 900], ["p7", "Dana", true, false, true, null],
  ].map(([id, firstName, active, isCommissioner, emailNotificationsEnabled, hoursAgo]) => ({ id, firstName, loginPin: id === "p7" ? null : "0000", active, isCommissioner, clubhouseAccess: id === "p1", emailNotificationsEnabled, forfeited: id === "p5", createdAt: T(2000), lastActiveAt: hoursAgo === null ? null : T(hoursAgo), ...PLAYER_PRESENCE[id] })),
};

export const REMINDERS = {
  reminders: [
    ["r1", "weekly", "Week 6 Slate is open", "scheduled", null, 0, 0, 0, IN(70)],
    ["r2", "final_lines", "Final lines for Sunday", "scheduled", null, 0, 0, 0, IN(16)],
    ["r3", "sunday_early_reveal", "Early picks are public", "sent", null, 7, 0, 1, T(5)],
    ["r4", "weekly_recap", "Week 4 recap", "sent", null, 8, 1, 0, T(120)],
    ["r5", "featured_window_reveal", "Featured game picks", "cancelled", "Nobody selected a represented game", 0, 0, 0, T(30)],
  ].map(([id, category, title, status, suppressionReason, emailDelivered, emailFailed, emailSuppressed, scheduledFor]) => ({ id, category, audience: "weekly", title, body: `${title}: sample body.`, scheduledFor, status, suppressionReason, emailDelivered, emailFailed, emailSuppressed })),
};

/** The Email center's preview of the Bowl Pool opening announcement: the subject, the phone message and a small stand-in for the email itself. */
const OPENING_STEPS = [
  "Claim your seat. The Bowl Pool is separate from the NFL pool, so you join it on its own.",
  "Every correct pick against the spread is one point.",
  "Lines lock at 8 AM Eastern on game day, and each pick locks at that game's kickoff.",
];
export const BOWL_OPENING_PREVIEW = {
  html: `<div style="font:16px/1.5 Arial,sans-serif;padding:24px;color:#222"><p style="font-weight:700;letter-spacing:.1em;color:#007e72;margin:0">BOWL POOL</p><h1 style="font:700 26px Georgia,serif;margin:8px 0">The Bowl Pool is open</h1><p>The 2026–27 Bowl Pool is open. Pick every bowl and College Football Playoff game against the spread, all the way through the National Championship on Jan 25.</p><h2 style="font:700 16px Arial,sans-serif;margin:24px 0 8px">How it works</h2><ol style="margin:0;padding-left:22px">${OPENING_STEPS.map((step) => `<li style="margin:0 0 8px">${step}</li>`).join("")}</ol><p style="margin:24px 0 0"><a href="#" style="background:#007e72;color:#fff;padding:12px 20px;text-decoration:none;font-weight:700">Claim your seat</a></p></div>`,
  images: [], warning: "", templateId: "bowl_pool_open", readOnly: true,
  source: "Current schedule · the words fill in from the real first game",
  subject: "The Bowl Pool is open: claim your seat",
  phone: { title: "The Bowl Pool is open", body: "Claim your seat and pick every bowl and playoff game against the spread. First game: Tue, Dec 15." },
};

/** The Trophy Room: two crowned seasons (one with co-champions and one pool not crowned yet), and an all-time table with qualified and unqualified players. */
const champion = (playerId, name) => ({ playerId, name });
const exit = (averageWeek, exits) => ({ averageWeek, exits });
const row = (playerId, name, seasons, ab, h, avg, slg, best, streak, survivorExit, titles) => ({ playerId, name, seasons, ab, h, avg, slg, bestSeason: best, longestStreak: streak, survivorExit, titles, qualified: ab >= 50 });
export const TROPHY_ROOM = {
  trophies: [
    { seasonYear: 2026, pickem: [champion("p1", "Gary"), champion("p4", "Rick")], survivor: null, bowl: [champion("p2", "Connor")] },
    { seasonYear: 2025, pickem: [champion("p3", "Tyler")], survivor: [champion("p5", "Zac")], bowl: null },
    { seasonYear: 2024, pickem: [champion("p3", "Tyler")], survivor: null, bowl: null },
  ],
  players: [
    row("p3", "Tyler", 2, 212, 127, 127 / 212, 171 / 212, { year: 2025, avg: 0.634, ab: 118 }, 11, exit(9.5, 2), { pickem: 1, survivor: 0 }),
    row("p1", "Gary", 2, 205, 118, 118 / 205, 160 / 205, { year: 2026, avg: 0.598, ab: 87 }, 9, exit(6, 1), { pickem: 1, survivor: 0 }),
    row("p4", "Rick", 2, 198, 111, 111 / 198, 149 / 198, { year: 2026, avg: 0.571, ab: 82 }, 8, exit(4.5, 2), { pickem: 1, survivor: 0 }),
    row("p2", "Connor", 2, 190, 120, 120 / 190, 150 / 190, { year: 2025, avg: 0.632, ab: 104 }, 7, exit(7, 2), { pickem: 0, survivor: 0 }),
    row("p6", "Ron", 2, 176, 91, 91 / 176, 118 / 176, { year: 2025, avg: 0.531, ab: 96 }, 6, exit(3.5, 2), { pickem: 0, survivor: 0 }),
    row("p7", "Al", 1, 34, 20, 20 / 34, 27 / 34, null, 5, exit(2, 1), { pickem: 0, survivor: 0 }),
    row("p8", "Dana", 1, 12, 5, 5 / 12, 7 / 12, null, 3, null, { pickem: 0, survivor: 0 }),
    row("p5", "Zac", 0, 0, 0, null, null, null, 0, null, { pickem: 0, survivor: 1 }),
  ],
};

// Each player's streaks, as the Trophy Room route sends them (now / best): the same people as the Performance fixture, and no streaks for players with no completed weeks.
const STREAKS = {
  p1: { noDonut: { longest: 12, current: 0 }, sweeps: { longest: 4, current: 4, total: 9 } },
  p3: { noDonut: { longest: 23, current: 9 }, sweeps: { longest: 5, current: 0, total: 14 } },
  p4: { noDonut: { longest: 8, current: 3 }, sweeps: { longest: 3, current: 0, total: 6 } },
  p2: { noDonut: { longest: 17, current: 17 }, sweeps: { longest: 6, current: 2, total: 12 } },
};
// games decided by half a point (won / lost) and pushes picked, as the route sends them
const HALF_POINT = { p3: [6, 4, 3], p1: [5, 5, 2], p4: [4, 6, 1], p2: [7, 3, 4], p6: [3, 5, 2], p7: [1, 1, 0], p8: [0, 1, 0], p5: [0, 0, 0] };
TROPHY_ROOM.players = TROPHY_ROOM.players.map((player) => ({ ...player, streaks: STREAKS[player.playerId] ?? null, halfWins: HALF_POINT[player.playerId][0], halfLosses: HALF_POINT[player.playerId][1], pushes: HALF_POINT[player.playerId][2] }));

/** The group's stats: a pool of eight over two seasons. */
const bucket = (wins, losses) => ({ wins, losses, picks: wins + losses, hitRate: wins / (wins + losses) });
const split = (wins, losses, share) => ({ ...bucket(wins, losses), share });
const NONE = { wins: 0, losses: 0, picks: 0, hitRate: null, share: null };   // a split with no graded pick, as the route sends it
const teamPicked = (teamId, name, abbreviation, wins, losses, share) => ({ teamId, name, abbreviation, ...bucket(wins, losses), share });
/** The five teams with the best hit rate (ties to the team picked more often), as the stats route sends them beside the five most picked. */
const byHitRate = (teams) => [...teams].sort((a, b) => b.hitRate - a.hitRate || b.picks - a.picks).slice(0, 5);
/** The same table turned over: the five least picked (ties by name) and the five with the lowest hit rate (ties to the team picked more often). */
const byLeastPicked = (teams) => [...teams].sort((a, b) => a.picks - b.picks || a.name.localeCompare(b.name)).slice(0, 5);
const byLowestHitRate = (teams) => [...teams].sort((a, b) => a.hitRate - b.hitRate || b.picks - a.picks || a.name.localeCompare(b.name)).slice(0, 5);
/** The four lists of a team table, for the faded teams (picked against). */
const listsOf = (teams) => ({ teams, teamsByHitRate: byHitRate(teams), teamsLeastPicked: byLeastPicked(teams), teamsByLowestHitRate: byLowestHitRate(teams) });
const leagueFaded = [
  teamPicked("ne", "New England Patriots", "NE", 214, 168, 0.085), teamPicked("nyj", "New York Jets", "NYJ", 190, 171, 0.08),
  teamPicked("car", "Carolina Panthers", "CAR", 181, 150, 0.074), teamPicked("lv", "Las Vegas Raiders", "LV", 160, 162, 0.072), teamPicked("ten", "Tennessee Titans", "TEN", 150, 131, 0.063),
];
const leagueTeams = [
  teamPicked("kc", "Kansas City Chiefs", "KC", 236, 190, 0.095), teamPicked("buf", "Buffalo Bills", "BUF", 211, 176, 0.086),
  teamPicked("phi", "Philadelphia Eagles", "PHI", 198, 171, 0.082), teamPicked("sf", "San Francisco 49ers", "SF", 187, 169, 0.079), teamPicked("det", "Detroit Lions", "DET", 176, 150, 0.073),
];
/** Net pts per player (all seasons): Rick is under the number overall. */
const NET_PTS = { p1: 180, p2: 295, p3: 96.5, p4: -62 };
/** Pick'em performance: the league, and four players (ids match the Trophy Room fixture, so its streak columns line up). */
export const POOL_STATS = {
  record: { ...bucket(2418, 2077), net: 1136.5, pushes: 96, pushedGames: 31, pushShare: 0.032 },
  teams: leagueTeams,
  teamsByHitRate: byHitRate(leagueTeams),
  teamsLeastPicked: byLeastPicked(leagueTeams),
  teamsByLowestHitRate: byLowestHitRate(leagueTeams),
  faded: listsOf(leagueFaded),
  mostPicked: leagueTeams[0],
  mostPickedTied: 1,
  bySeason: [{ seasonYear: 2026, ...bucket(1190, 1013), net: 402.5 }, { seasonYear: 2025, ...bucket(1228, 1064), net: 734 }],
  weeks: { total: 1120, donut: 262, split: 548, sweep: 310 },
  splits: {
    side: { favorite: split(1270, 1048, 0.516), underdog: split(1070, 960, 0.452) },
    venue: { home: split(1215, 1047, 0.503), away: split(1103, 1004, 0.469), international: split(78, 69, 0.033) },
  },
  graded: 4495,
  // This season alone (the two tables' All-time / This season switch): the Bills lead this year, and the Raiders come in.
  thisSeason: (() => {
    const teams = [teamPicked("buf", "Buffalo Bills", "BUF", 118, 84, 0.092), teamPicked("kc", "Kansas City Chiefs", "KC", 101, 96, 0.089), teamPicked("lv", "Las Vegas Raiders", "LV", 88, 92, 0.082), teamPicked("det", "Detroit Lions", "DET", 90, 70, 0.073), teamPicked("phi", "Philadelphia Eagles", "PHI", 77, 75, 0.069)];
    return {
      seasonYear: 2026, teams, teamsByHitRate: byHitRate(teams), teamsLeastPicked: byLeastPicked(teams), teamsByLowestHitRate: byLowestHitRate(teams), faded: listsOf(leagueFaded.slice(0, 4)),
      splits: { side: { favorite: split(640, 505, 0.52), underdog: split(512, 470, 0.446) }, venue: { home: split(600, 500, 0.5), away: split(590, 513, 0.5), international: split(38, 38, 0.034) } },
    };
  })(),
  players: [
    ["p1", "Gary", bucket(612, 498), { donut: 41, split: 118, sweep: 71 }, 0.55, 0.52, "buf", "Buffalo Bills", "BUF"],
    ["p3", "Tyler", bucket(587, 523), { donut: 52, split: 110, sweep: 68 }, 0.49, 0.5, "kc", "Kansas City Chiefs", "KC"],
    ["p4", "Rick", bucket(551, 519), { donut: 58, split: 119, sweep: 53 }, 0.5, 0.49, "phi", "Philadelphia Eagles", "PHI"],
    ["p2", "Connor", bucket(644, 466), { donut: 33, split: 120, sweep: 77 }, 0.57, 0.46, "kc", "Kansas City Chiefs", "KC"],
  ].map(([playerId, name, record, weeks, favoriteShare, homeShare, teamId, teamName, teamAbbreviation]) => {
    const teams = [teamPicked(teamId, teamName, teamAbbreviation, Math.round(record.wins * 0.11), Math.round(record.losses * 0.1), 0.105), teamPicked("sf", "San Francisco 49ers", "SF", Math.round(record.wins * 0.09), Math.round(record.losses * 0.09), 0.088), teamPicked("det", "Detroit Lions", "DET", Math.round(record.wins * 0.08), Math.round(record.losses * 0.07), 0.074)];
    return {
      playerId, name,
      record: { ...record, net: NET_PTS[playerId], pushes: 14, pushedGames: 12, pushShare: 0.011 },
      teams,
      teamsByHitRate: byHitRate(teams),
      teamsLeastPicked: byLeastPicked(teams),
      teamsByLowestHitRate: byLowestHitRate(teams),
      faded: listsOf(leagueFaded.slice(1, 4)),
      mostPicked: teams[0],
      mostPickedTied: playerId === "p4" ? 3 : 1,   // Rick has three teams tied for his most picked
      bySeason: [{ seasonYear: 2026, ...bucket(Math.round(record.wins * 0.5), Math.round(record.losses * 0.5)), net: NET_PTS[playerId] * 0.4 }, { seasonYear: 2025, ...bucket(Math.round(record.wins * 0.5), Math.round(record.losses * 0.5)), net: NET_PTS[playerId] * 0.6 }],
      weeks: { total: weeks.donut + weeks.split + weeks.sweep, ...weeks },
      splits: {
        side: { favorite: split(Math.round(record.wins * 0.53), Math.round(record.losses * 0.43), favoriteShare - 0.02), underdog: split(Math.round(record.wins * 0.44), Math.round(record.losses * 0.54), 0.97 - favoriteShare) },
        venue: { home: split(Math.round(record.wins * 0.5), Math.round(record.losses * 0.5), homeShare), away: split(Math.round(record.wins * 0.45), Math.round(record.losses * 0.45), 0.95 - homeShare), international: split(Math.round(record.wins * 0.03), Math.round(record.losses * 0.03), 0.03) },
      },
      graded: record.picks,
      // Rick has no graded pick this season yet: his teams table says so.
      thisSeason: playerId === "p4"
        ? { seasonYear: 2026, teams: [], teamsByHitRate: [], teamsLeastPicked: [], teamsByLowestHitRate: [], faded: listsOf([]), splits: { side: { favorite: NONE, underdog: NONE }, venue: { home: NONE, away: NONE, international: NONE } } }
        : { seasonYear: 2026, teams: teams.slice(0, 2), teamsByHitRate: byHitRate(teams.slice(0, 2)), teamsLeastPicked: byLeastPicked(teams.slice(0, 2)), teamsByLowestHitRate: byLowestHitRate(teams.slice(0, 2)), faded: listsOf(leagueFaded.slice(2, 4)), splits: { side: { favorite: split(60, 40, 0.5), underdog: split(48, 46, 0.47) }, venue: { home: split(55, 45, 0.5), away: split(56, 44, 0.5), international: split(3, 3, 0.03) } } },
    };
  }),
};
