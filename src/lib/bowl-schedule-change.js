import { dateFormat } from "./date-format.js";

/**
 * What a Bowl schedule change from ESPN says on the Commissioner's Fix a bowl card (owner, 2026-12-02): the bowl it is, what moved (the kickoff,
 * the teams, or both), and the old and new values, so a card never reads "1:30 PM -> 1:30 PM". ESPN only filling in a team that was Team TBD is
 * not logged at all (the database leaves it out), so a team line here means a team that was set was replaced.
 *
 * @typedef {{ old_kickoff_at: string | null, new_kickoff_at: string | null, reason: string | null, detected_at: string, bowlName?: string | null,
 *   oldAway?: string | null, newAway?: string | null, oldHome?: string | null, newHome?: string | null }} BowlChange
 */

const KICKOFF = dateFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
/** @param {string | null | undefined} away @param {string | null | undefined} home */
const matchup = (away, home) => `${away ?? "Team TBD"} at ${home ?? "Team TBD"}`;

/** @param {BowlChange} change @returns {{ title: string, sub: string }} */
export function describeBowlChange(change) {
  const bowl = change.bowlName ?? "A bowl";
  if (change.reason) return { title: change.reason, sub: `${bowl} · from ESPN` };
  const oldAt = change.old_kickoff_at ? Date.parse(change.old_kickoff_at) : NaN;
  const newAt = change.new_kickoff_at ? Date.parse(change.new_kickoff_at) : NaN;
  const timeMoved = oldAt !== newAt && (Number.isFinite(oldAt) || Number.isFinite(newAt));
  const teamsChanged = (change.oldAway ?? null) !== (change.newAway ?? null) || (change.oldHome ?? null) !== (change.newHome ?? null);
  const was = matchup(change.oldAway, change.oldHome);
  const now = matchup(change.newAway, change.newHome);
  if (timeMoved) {
    const when = (/** @type {number} */ value) => KICKOFF.format(new Date(Number.isFinite(value) ? value : Date.parse(change.detected_at)));
    return { title: `${when(oldAt)} → ${when(newAt)}`, sub: teamsChanged ? `${bowl} · kickoff moved, now ${now} (was ${was})` : `${bowl} · kickoff moved by ESPN` };
  }
  if (teamsChanged) return { title: `Now ${now}`, sub: `${bowl} · was ${was}, changed by ESPN` };
  return { title: "Updated by ESPN", sub: bowl };
}
