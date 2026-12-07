// @ts-check
// The Bowl Pool's backup for early lines (owner, 2026-12-07): CollegeFootballData.com's sportsbook lines, used only for a game ESPN has no
// line for yet. ESPN's line, once it has one, always takes over a preliminary line from here. Pure functions; the fetching is in
// `bowl-score-backup.ts` and the saving in `bowl-sync-schedule.ts`.
import { backupGameFor, schoolKey } from "./bowl-score-backup-match.js";
import { easternParts } from "./eastern-time.js";

/** @typedef {{ provider?: string, spread?: number | string | null }} CfbdLine */
/** @typedef {import("./bowl-score-backup-match.js").CfbdGame & { lines?: CfbdLine[] }} CfbdLineGame */

/** The Eastern hours the backup is read in (every two hours, 7 AM to 9 PM): eight calls a day at most, and only while a game lacks an ESPN line,
 * so with the score backup it stays inside the free key's 1,000 a month. */
export const LINE_BACKUP_HOURS = [7, 9, 11, 13, 15, 17, 19, 21];

/** Whether this run reads the backup: the first quarter hour of one of LINE_BACKUP_HOURS, Eastern. @param {Date} now */
export function lineBackupDue(now) {
  const { hour, minute } = easternParts(now);
  return LINE_BACKUP_HOURS.includes(hour) && minute < 15;
}

/** Books in the order trusted: the consensus first, then the big books. */
const PREFERRED = ["consensus", "draftkings", "espn bet", "bovada", "william hill (new jersey)"];

/**
 * The backup's spread for an ESPN game, read the way ESPN's is (negative favours ESPN's home team), and the book it came from; null when the
 * backup has no line for it.
 * @param {import("./bowl-pool-espn-schedule.js").EspnEvent} event
 * @param {CfbdLineGame[]} games
 * @returns {{ spread: number, provider: string } | null}
 */
export function backupSpreadFor(event, games) {
  const match = backupGameFor(event, games);
  if (!match) return null;
  const game = games.find((candidate) => String(candidate.id) === match.id) ?? games.find((candidate) => (candidate.homeTeam ?? candidate.home_team) === match.home.name && (candidate.awayTeam ?? candidate.away_team) === match.away.name);
  const lines = (game?.lines ?? []).map((line) => ({ provider: String(line.provider ?? ""), spread: typeof line.spread === "string" ? Number(line.spread) : line.spread })).filter((line) => typeof line.spread === "number" && Number.isFinite(line.spread));
  if (!lines.length) return null;
  const rank = (/** @type {string} */ provider) => { const index = PREFERRED.indexOf(provider.toLowerCase()); return index === -1 ? PREFERRED.length : index; };
  const best = [...lines].sort((a, b) => rank(a.provider) - rank(b.provider))[0];
  // CollegeFootballData's spread is its home team's. A neutral-site bowl can list the schools the other way round from ESPN: then it flips.
  const espnAway = event.competitions?.[0]?.competitors?.find((competitor) => competitor.homeAway === "away")?.team;
  const awayKeys = new Set([espnAway?.location, espnAway?.shortDisplayName, espnAway?.displayName].filter(Boolean).map(schoolKey));
  const swapped = awayKeys.has(schoolKey(match.home.name));
  const spread = /** @type {number} */ (best.spread);
  return { spread: swapped ? -spread : spread, provider: best.provider || "a sportsbook" };
}
