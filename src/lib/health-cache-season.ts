import { currentSeasonPhase } from "@/lib/season-phase";
import { mayBeOffSeason, OFF_SEASON_CDN_SECONDS } from "@/lib/health-cache";

/** Whether it is the off-season now: no database read from August to January. */
export async function isOffSeason(at = new Date()) {
  return mayBeOffSeason(at) && (await currentSeasonPhase(at)) === "off_season";
}

/** The CDN window for a healthy game-day probe: its own window in season, 6 hours in the off-season. */
export async function seasonalCdnSeconds(cdnSeconds: number, at = new Date()) {
  return (await isOffSeason(at)) ? Math.max(cdnSeconds, OFF_SEASON_CDN_SECONDS) : cdnSeconds;
}
