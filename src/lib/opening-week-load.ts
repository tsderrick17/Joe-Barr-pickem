import { assessOpeningWeekChecklist } from "@/lib/opening-week-checklist";
import { assessSeasonReadiness } from "@/lib/season-readiness";
import { runLaunchPreflight } from "@/lib/launch-preflight";
import { currentSeasonYear } from "@/lib/season";
import { supabaseAdmin } from "@/lib/supabase-admin";

/** A read the checklist could not make; the message is safe to show the Commissioner. */
export class OpeningWeekReadError extends Error {}

/**
 * The opening-week checklist (which folds in season readiness and the full live launch preflight), read the same way for the Season page and
 * for the watchdog's run before the first lock. Read-only: it never opens a period, imports games, sends email or changes a pick.
 */
export async function loadOpeningWeekChecklist() {
  const season = currentSeasonYear();
  const { data: seasonRow, error: seasonError } = await supabaseAdmin.from("seasons").select("id, state").eq("year", season).maybeSingle();
  if (seasonError || !seasonRow) throw new OpeningWeekReadError("The current season could not be read for the opening-week checklist.");

  const { data: periods, error: periodsError } = await supabaseAdmin
    .from("scoring_periods")
    .select("id, display_name, display_order, status, period_type, max_picks, starts_at")
    .eq("season_id", seasonRow.id)
    .order("display_order");
  if (periodsError) throw new OpeningWeekReadError("The opening-week checklist could not read scoring periods.");

  const periodIds = (periods ?? []).map((period) => period.id);
  const [gamesResult, playersResult, remindersResult, deliveryFailuresResult, automationResult] = await Promise.all([
    periodIds.length ? supabaseAdmin.from("games").select("id, scoring_period_id, gameweek_key, kickoff_at, line_lock_at, away_team_id, home_team_id, status").in("scoring_period_id", periodIds) : Promise.resolve({ data: [], error: null }),
    supabaseAdmin.from("players").select("id", { count: "exact", head: true }).eq("active", true),
    supabaseAdmin.from("push_reminders").select("id, status, processing_started_at").in("status", ["scheduled", "sending", "failed"]),
    supabaseAdmin.from("email_reminder_deliveries").select("id", { count: "exact", head: true }).in("status", ["failed", "suppressed"]).gte("attempted_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()),
    runLaunchPreflight().catch(() => null),
  ]);
  if (gamesResult.error || playersResult.error || remindersResult.error || deliveryFailuresResult.error) throw new OpeningWeekReadError("The opening-week checklist could not read the current records.");

  const games = gamesResult.data ?? [];
  const readiness = assessSeasonReadiness({
    seasonState: seasonRow.state,
    periods: periods ?? [],
    games,
    reminders: remindersResult.data ?? [],
    emailDeliveryFailures: deliveryFailuresResult.count ?? 0,
  });
  return {
    season,
    periods: periods ?? [],
    games,
    automationAvailable: Boolean(automationResult),
    ...assessOpeningWeekChecklist({
      periods: periods ?? [],
      games,
      activePlayerCount: playersResult.count ?? 0,
      automationChecks: automationResult?.checks ?? [],
      readinessChecks: readiness.checks,
    }),
  };
}
