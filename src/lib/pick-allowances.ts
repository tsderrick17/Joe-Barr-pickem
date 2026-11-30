import { retrySafeRead } from "@/lib/retry-safe-read";
import { supabaseAdmin } from "@/lib/supabase-admin";

/**
 * The extra picks the Commissioner has given for one week (owner, 2026-11-29): player id -> how many (only players who have some).
 * Extras are optional on top of the week's limit; the database's pick_limit_for is what finally refuses a pick over the limit, so this read
 * only lets the app show the room and give a plain answer first. `null` when the read failed: the caller says so rather than guess.
 */
export async function loadExtraPicks(scoringPeriodId: string): Promise<Map<string, number> | null> {
  const { data, error } = await retrySafeRead(() => supabaseAdmin.from("pick_allowances").select("player_id, extra_picks").eq("scoring_period_id", scoringPeriodId));
  if (error || !data) return null;
  return new Map(data.map((row) => [row.player_id, row.extra_picks]));
}
