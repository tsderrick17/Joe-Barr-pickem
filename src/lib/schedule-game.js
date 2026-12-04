/**
 * Builds the schedule fields that are safe to upsert. Status is deliberately
 * omitted so a daily schedule refresh cannot overwrite a final, postponed, or
 * cancelled game.
 * @param {{ externalGameId: string, scoringPeriodId: string, awayTeamId: string | undefined, homeTeamId: string | undefined, kickoffAt: string, lineLockAt: string,
 *   isInternational: boolean, oddsEventId?: string }} game
 */
export function buildScheduleGame({
  externalGameId,
  scoringPeriodId,
  awayTeamId,
  homeTeamId,
  kickoffAt,
  lineLockAt,
  isInternational,
  oddsEventId = externalGameId,
}) {
  return {
    external_game_id: externalGameId,
    odds_event_id: oddsEventId,
    scoring_period_id: scoringPeriodId,
    away_team_id: awayTeamId,
    home_team_id: homeTeamId,
    kickoff_at: kickoffAt,
    line_lock_at: lineLockAt,
    is_international: isInternational,
  };
}
