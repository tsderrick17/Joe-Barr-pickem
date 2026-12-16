import { dateFormat } from "./date-format.js";
/**
 * NFL schedule reviews in words (autopilot, owner 2026-12-03): what the schedule provider says changed about a game the importer may not change
 * by itself, as the Commissioner reads it on Game day. Pure, so the words are tested without a database.
 */
const KICKOFF = dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * A kickoff as Game day shows it: "Sun, Dec 6, 1:00 PM ET"; a missing one reads "no time".
 * @param {string | null | undefined} iso
 */
export function kickoffWords(iso) {
  const at = Date.parse(iso ?? "");
  return Number.isFinite(at) ? `${KICKOFF.format(new Date(at))} ET` : "no time";
}

/**
 * One review in words. `teams` maps team id to abbreviation, `weeks` maps scoring period id to its name.
 * @param {{ review_type: string, saved_snapshot: Record<string, any>, provider_snapshot: Record<string, any> }} review
 * @param {Map<string, string>} teams
 * @param {Map<string, string>} weeks
 */
export function describeScheduleReview(review, teams, weeks) {
  const saved = review.saved_snapshot ?? {}, provider = review.provider_snapshot ?? {};
  const pair = (/** @type {Record<string, any>} */ snap) => `${teams.get(snap.away_team_id) ?? "?"} at ${teams.get(snap.home_team_id) ?? "?"}`;
  const week = (/** @type {Record<string, any>} */ snap) => weeks.get(snap.scoring_period_id) ?? "another week";
  const matchup = pair(saved);
  if (review.review_type === "team_identity_change") {
    return { matchup, week: week(saved), title: "Teams changed", change: `The schedule now lists ${pair(provider)}; saved as ${matchup}.` };
  }
  if (review.review_type === "scoring_period_change") {
    return { matchup, week: week(saved), title: "Moved to another week", change: `The schedule now puts it in ${week(provider)}, ${kickoffWords(provider.kickoff_at)}; saved in ${week(saved)}.` };
  }
  return { matchup, week: week(saved), title: "New time after its line locked", change: `${kickoffWords(saved.kickoff_at)} → ${kickoffWords(provider.kickoff_at)}.` };
}
