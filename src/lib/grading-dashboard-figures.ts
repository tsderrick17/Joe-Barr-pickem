import type { GameStatus } from "@/lib/db-statuses";
import { SCORE_POLLING_RETRY_MINUTES } from "@/lib/score-check-backoff";
import { dateFormat } from "./date-format.js";

// The Grading dashboard's figures worked out from rows already read: each game's state, how long finals took to settle, and which check of the
// score-polling ladder found them. Nothing here reads the database.

export const GAME_STATUS_GRACE_MINUTES = 15;

export function minutesSince(value: string | null, now: Date) {
  if (!value) return null;
  const minutes = Math.floor((now.getTime() - new Date(value).getTime()) / 60000);
  return Math.max(0, minutes);
}

function normalizedLatency(game: { id: string; kickoff_at: string; finalized_at: string | null }, games: Array<{ id: string; kickoff_at: string }>) {
  const sorted = [...games].sort((left, right) => new Date(left.kickoff_at).getTime() - new Date(right.kickoff_at).getTime());
  let windowStart = -Infinity;
  let windowEnd = -Infinity;
  const windowEnds = new Map<string, number>();
  for (const item of sorted) {
    const kickoff = new Date(item.kickoff_at).getTime();
    if (kickoff - windowStart > 30 * 60_000) { windowStart = kickoff; windowEnd = kickoff; }
    else windowEnd = Math.max(windowEnd, kickoff);
    windowEnds.set(item.id, windowEnd);
  }
  const finalized = game.finalized_at ? new Date(game.finalized_at).getTime() : NaN;
  const anchor = windowEnds.get(game.id) ?? new Date(game.kickoff_at).getTime();
  return Number.isFinite(finalized) ? Math.max(0, Math.round((finalized - anchor) / 60000)) : null;
}

export function gameState(game: { status: GameStatus; kickoff_at: string; finalized_at: string | null }, pending: number, now: Date) {
  if (game.status === "final") return pending > 0 ? "needs_review" : "settled";
  if (game.status === "live") return "live";
  if (game.status === "postponed" || game.status === "cancelled") return "held";
  const staleAfter = new Date(game.kickoff_at).getTime() + GAME_STATUS_GRACE_MINUTES * 60_000;
  return staleAfter < now.getTime() ? "stale" : "scheduled";
}

/** One item per check of the score-polling ladder, with how many finals each found over the season. */
export function ladderSummaryFrom(ladderCounts: Map<number, number>) {
  const ladderTotal = [...ladderCounts.values()].reduce((sum, count) => sum + count, 0);
  // One item per check: the last has no gap after it (windowMinutes 0), but a final can still be found on it.
  const ladderSummary = [...SCORE_POLLING_RETRY_MINUTES, 0].map((windowMinutes, index) => {
    const rung = index + 1;
    const newFinals = ladderCounts.get(rung) ?? 0;
    return { rung, windowMinutes, newFinals, pickedUp: newFinals, percentage: ladderTotal ? Math.round((newFinals / ladderTotal) * 100) : 0, newFinalsPercentage: ladderTotal ? Math.round((newFinals / ladderTotal) * 100) : 0 };
  });
  return ladderSummary;
}

type SettledRow = { id: string; state: string; away: string; home: string; kickoffAt: string; finalizedAt: string | null };
type ScheduleGame = { id: string; scoring_period_id: string; kickoff_at: string; finalized_at: string | null; status: string };

/** How long finals took to settle: this period's games, the period before it, and every period of the season. */
export function settlementFigures(gameRows: SettledRow[], previousGameRows: Array<{ id: string; kickoff_at: string; finalized_at: string | null; status: string }>, periods: Array<{ id: string; display_name: string }>, scheduleGames: ScheduleGame[]) {
  const settlementLatencies = gameRows.filter((game) => game.state === "settled" && game.finalizedAt).map((game) => normalizedLatency({ id: game.id, kickoff_at: game.kickoffAt, finalized_at: game.finalizedAt }, gameRows.map((item) => ({ id: item.id, kickoff_at: item.kickoffAt })))).filter((value): value is number => value !== null);
  const settlementLatency = { averageMinutes: settlementLatencies.length ? Math.round(settlementLatencies.reduce((sum, value) => sum + value, 0) / settlementLatencies.length) : null, slowestMinutes: settlementLatencies.length ? Math.max(...settlementLatencies) : null, samples: settlementLatencies.length };
  const previousGames = previousGameRows.map((game) => ({ id: game.id, kickoff_at: game.kickoff_at, finalized_at: game.finalized_at, status: game.status }));
  const previousLatencies = previousGames.filter((game) => game.status === "final" && game.finalized_at).map((game) => normalizedLatency(game, previousGames)).filter((value): value is number => value !== null);
  const previousAverage = previousLatencies.length ? Math.round(previousLatencies.reduce((sum, value) => sum + value, 0) / previousLatencies.length) : null;
  const latencyHistory = gameRows.filter((game) => game.state === "settled" && game.finalizedAt).map((game) => ({
    label: `${game.away} at ${game.home} · ${dateFormat("en-US", { month: "short", day: "numeric" }).format(new Date(game.kickoffAt))}`,
    shortLabel: dateFormat("en-US", { month: "short", day: "numeric" }).format(new Date(game.kickoffAt)),
    minutes: normalizedLatency({ id: game.id, kickoff_at: game.kickoffAt, finalized_at: game.finalizedAt }, gameRows.map((item) => ({ id: item.id, kickoff_at: item.kickoffAt }))) ?? 0,
  }));
  const periodLatencyHistory = periods.map((item) => {
    const values = scheduleGames.filter((game) => game.scoring_period_id === item.id && game.status === "final" && game.finalized_at)
      .map((game) => normalizedLatency(game, scheduleGames.map((item) => ({ id: item.id, kickoff_at: item.kickoff_at })))).filter((value): value is number => value !== null);
    return { id: item.id, label: item.display_name, shortLabel: item.display_name, averageMinutes: values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null, samples: values.length };
  }).filter((item) => item.samples > 0);
  return { settlementLatency, previousAverage, latencyHistory, periodLatencyHistory };
}
