import { easternDateTimeToUtc } from "./schedule-time.js";
import { bowlOpeningDay } from "./bowl-opening-day.js";
import { finalIsOverdue } from "./final-overdue.js";

/**
 * Return the canonical compact college label for Bowl cards.  The schedule
 * import supplies official abbreviations/short names; the initials fallback
 * keeps an unassigned or newly added school readable until that metadata is
 * available.  Callers should retain the full name in a title/aria-label.
 */
/**
 * @typedef {{ abbreviation?: string | null, short_name?: string | null, full_name?: string | null }} BowlTeamNames
 */

/** @param {BowlTeamNames | null | undefined} team */
export function bowlTeamDisplayLabel(team) {
  if (!team) return "TBD";
  const abbreviation = typeof team.abbreviation === "string" ? team.abbreviation.trim() : "";
  if (abbreviation) return abbreviation.toUpperCase();
  const shortName = typeof team.short_name === "string" ? team.short_name.trim() : "";
  if (shortName) return shortName;
  const fullName = typeof team.full_name === "string" ? team.full_name.trim() : "";
  if (!fullName) return "TBD";
  const words = fullName.replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
  return words.length > 1 ? words.map((word) => word[0]).join("").slice(0, 4).toUpperCase() : fullName.slice(0, 4).toUpperCase();
}

/** @param {unknown} value */
function normalizedBowlTeamLabel(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").toUpperCase() : "";
}

/**
 * Return compact labels for one matchup without allowing a same-game collision.
 * @param {BowlTeamNames | null | undefined} first @param {BowlTeamNames | null | undefined} second
 */
export function bowlMatchupTeamLabels(first, second) {
  const firstBase = bowlTeamDisplayLabel(first);
  const secondBase = bowlTeamDisplayLabel(second);
  if (normalizedBowlTeamLabel(firstBase) !== normalizedBowlTeamLabel(secondBase)) return [firstBase, secondBase];

  /** @type {(team: BowlTeamNames | null | undefined, base: string) => string[]} */
  const candidates = (team, base) => [
    base,
    typeof team?.short_name === "string" ? team.short_name.trim() : "",
    typeof team?.full_name === "string" ? team.full_name.trim() : "",
  ].filter(Boolean).filter((value, index, values) => values.findIndex((candidate) => normalizedBowlTeamLabel(candidate) === normalizedBowlTeamLabel(value)) === index);
  const firstCandidates = candidates(first, firstBase);
  const secondCandidates = candidates(second, secondBase);
  for (const firstLabel of firstCandidates) {
    for (const secondLabel of secondCandidates) {
      if (normalizedBowlTeamLabel(firstLabel) !== normalizedBowlTeamLabel(secondLabel)) return [firstLabel, secondLabel];
    }
  }

  return [`${firstBase} (1)`, `${secondBase} (2)`];
}

/**
 * 3:00 AM Eastern on the Monday after Selection Sunday (bowlOpeningDay: December 7 in 2026, December 6 in 2027). Commissioners bypass this
 * player-facing gate.
 * @param {number} seasonYear
 */
export function bowlPoolLaunchAt(seasonYear) {
  return easternDateTimeToUtc(seasonYear, 12, bowlOpeningDay(seasonYear), 3).toISOString();
}

/** Sort by ATS wins, then smallest absolute difference from the CFP final total. */
/**
 * Bowl standings order, used by the Bowl Card. Most wins first. Once the
 * championship game is final, the same rule as the database champion: a guess
 * beats no guess, then the closest guess wins. Remaining ties: fewer losses,
 * then a stable player order.
 *
 * @param {{ wins: number, losses?: number | null, tiebreakerTotal?: number | null, playerId: string }} first
 * @param {{ wins: number, losses?: number | null, tiebreakerTotal?: number | null, playerId: string }} second
 * @param {number | null} [finalCombinedPoints]
 */
export function compareBowlPoolStandings(first, second, finalCombinedPoints = null) {
  if (first.wins !== second.wins) return second.wins - first.wins;
  if (typeof finalCombinedPoints === "number" && Number.isInteger(finalCombinedPoints)) {
    // A missing guess loses the tiebreaker to any guess (it is not a guess of 0).
    const firstDifference = typeof first.tiebreakerTotal === "number" && Number.isInteger(first.tiebreakerTotal) ? Math.abs(first.tiebreakerTotal - finalCombinedPoints) : null;
    const secondDifference = typeof second.tiebreakerTotal === "number" && Number.isInteger(second.tiebreakerTotal) ? Math.abs(second.tiebreakerTotal - finalCombinedPoints) : null;
    if (firstDifference !== null && secondDifference === null) return -1;
    if (firstDifference === null && secondDifference !== null) return 1;
    if (firstDifference !== null && secondDifference !== null && firstDifference !== secondDifference) return firstDifference - secondDifference;
  }
  return (first.losses ?? 0) - (second.losses ?? 0) || String(first.playerId).localeCompare(String(second.playerId));
}

/**
 * A player's tiebreaker guess as another player may see it: hidden from everyone else (the Commissioner too) until the title game kicks
 * off, like a pick (owner, 2026-12-14: "Tiebreakers need to be hidden on bowl pool!"). A player always sees their own.
 * @param {number | null | undefined} guess
 * @param {{ own: boolean, titleKickoff?: string | null, now?: Date }} when
 * @returns {number | null}
 */
export function shownTiebreaker(guess, { own, titleKickoff = null, now = new Date() }) {
  if (guess === null || guess === undefined) return null;
  if (own) return guess;
  return titleKickoff && new Date(titleKickoff) <= now ? guess : null;
}

/**
 * The school's name as a player knows it ("Ohio State", "Georgia Southern"):
 * the saved short name, then the full name. Abbreviations are only a last
 * resort, because many schools share look-alike abbreviations.
 * @param {BowlTeamNames | null | undefined} team
 */
export function bowlTeamName(team) {
  if (!team) return "TBD";
  for (const candidate of [team.short_name, team.full_name]) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return bowlTeamDisplayLabel(team);
}


/**
 * The word for a game the Commissioner has recorded as postponed, cancelled or no contest, or undefined for any other game: it stands where the
 * venue (picks page) or the line (Bowl Card) would be, so a locked or never-graded game is never a mystery.
 * @param {string | null | undefined} status
 */
export function bowlDisruptionLabel(status) {
  return /** @type {Record<string, string>} */ ({ postponed: "Postponed", cancelled: "Cancelled", no_contest: "No contest" })[status ?? ""];
}

/**
 * The word that stands in for the venue (picks page) or the line (Bowl Card) when a game needs one: the disruption label, or "Final score pending" for a
 * game that kicked off hours ago and has no final yet (the same rule as the Commissioner's overdue-final alert), so a game that is taking long is never a mystery.
 * @param {{ status?: string | null, kickoff_at?: string | null }} game
 * @param {Date} [now]
 */
export function bowlGameNote(game, now = new Date()) {
  return bowlDisruptionLabel(game.status) ?? (finalIsOverdue(game, now) ? "Final score pending" : undefined);
}

/**
 * A bowl's name as the Bowl Card's column heads it: its full name (less "Football Classic", but the Frisco Football Classic reads "Frisco Classic" so it never doubles the Frisco Bowl), with (QF) or (SF) after a playoff
 * quarterfinal or semifinal. The clubhouse's Bowl sheet uses the same names.
 * @param {{ bowl_name?: string | null, provider_game_id?: string | null, kickoff_at?: string | null }} game
 */
export function bowlColumnName(game) {
  const name = (game.bowl_name || "Bowl").replace(/^Frisco Football Classic$/i, "Frisco Classic").replace(/ Football Classic$/i, "");
  const cleanName = name.replace(/\s*\([^)]*\)$/, "");
  // The 12-team playoff's hosts, for the seasons whose rows were named before the round rode on the name (through the 2026 season, its
  // games in early 2027). From the 2027 season the hosts rotate and the schedule pull writes ESPN's round on the name: "Fiesta (QF)".
  const twelveTeamEra = !game.kickoff_at || Date.parse(game.kickoff_at) < Date.parse("2027-07-01T00:00:00Z");
  const qfBowl = twelveTeamEra && /^(fiesta|cotton|peach|rose)(?: bowl)?$/i.test(cleanName);
  const sfBowl = twelveTeamEra && /^(orange|sugar)(?: bowl)?$/i.test(cleanName);
  if (/\(QF\)$|quarterfinal|quarter/i.test(name) || /quarterfinal/i.test(game.provider_game_id ?? "") || qfBowl) return `${cleanName} (QF)`;
  if (/\(SF\)$|semifinal|semi/i.test(name) || /semifinal/i.test(game.provider_game_id ?? "") || sfBowl) return `${cleanName} (SF)`;
  return name;
}

/**
 * The Commissioner's preview picks (a side chosen before a game had teams) that still stand: only for games that have no teams yet. Once
 * ESPN names the teams, a preview is not a pick (it is never graded), so it is not shown as one; the game reads open until a team is
 * picked (owner, 2026-12-07: the Bowl Card showed "FAV" for previews on games that had their teams).
 * @param {unknown} previews @param {Array<{ id: string, away_team_id?: string | null, home_team_id?: string | null }>} games
 * @returns {Array<{ game_id: string, side: "favorite" | "underdog" }>}
 */
export function livePreviewSelections(previews, games) {
  if (!Array.isArray(previews)) return [];
  const open = new Set(games.filter((game) => !game.away_team_id && !game.home_team_id).map((game) => game.id));
  return previews.filter((pick) => pick && open.has(pick.game_id) && (pick.side === "favorite" || pick.side === "underdog"));
}
