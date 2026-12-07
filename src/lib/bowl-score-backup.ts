import { providerSignal } from "@/lib/execution-context";
import { cfbdGame, type CfbdGame } from "@/lib/bowl-score-backup-match.js";
import type { CfbdLineGame } from "@/lib/bowl-line-backup.js";

// The Bowl Pool's second score source: CollegeFootballData.com's postseason games (owner, 2026-12-03). Its free key goes in CFBD_API_KEY; without
// one there is no backup and ESPN's final stands alone, as before. One call reads a whole postseason.

/** Whether a CollegeFootballData key is set. */
export function scoreBackupConfigured() {
  return Boolean(process.env.CFBD_API_KEY?.trim());
}

type BackupRead = { games: CfbdGame[] } | { problem: "rejected" | "unreachable" };

async function readPostseason(seasonYear: number, path: "games" | "lines" = "games"): Promise<BackupRead> {
  const key = process.env.CFBD_API_KEY?.trim();
  if (!key) return { problem: "unreachable" };
  try {
    const response = await fetch(`https://api.collegefootballdata.com/${path}?${new URLSearchParams({ year: String(seasonYear), seasonType: "postseason" })}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: providerSignal(12_000), cache: "no-store",
    });
    if (response.status === 401 || response.status === 403) return { problem: "rejected" };
    if (!response.ok) return { problem: "unreachable" };
    const payload = await response.json().catch(() => null);
    return Array.isArray(payload) ? { games: payload as CfbdGame[] } : { problem: "unreachable" };
  } catch {
    return { problem: "unreachable" };
  }
}

/** The backup's postseason games for the worker: null when no backup is set up, "unavailable" when it could not be read. */
export async function backupPostseasonGames(seasonYear: number): Promise<CfbdGame[] | null | "unavailable"> {
  if (!scoreBackupConfigured()) return null;
  const read = await readPostseason(seasonYear);
  return "games" in read ? read.games : "unavailable";
}

/** The backup's sportsbook lines for a whole postseason, for games ESPN has no line for yet (owner, 2026-12-07): null when no key is set,
 * "unavailable" when it could not be read. One call reads every bowl. */
export async function backupPostseasonLines(seasonYear: number): Promise<CfbdLineGame[] | null | "unavailable"> {
  if (!scoreBackupConfigured()) return null;
  const read = await readPostseason(seasonYear, "lines");
  return "games" in read ? read.games as CfbdLineGame[] : "unavailable";
}

/**
 * For the Commissioner's Bowl Pool readiness: whether the backup answers, checked on last season's postseason (always complete), so the key and the
 * answer's shape are proven before the first bowl of the season.
 */
export async function checkScoreBackup(lastSeasonYear: number): Promise<{ state: "off" | "ok" | "rejected" | "unreachable"; finals?: number }> {
  if (!scoreBackupConfigured()) return { state: "off" };
  const read = await readPostseason(lastSeasonYear);
  if (!("games" in read)) return { state: read.problem };
  const finals = read.games.map(cfbdGame).filter((game) => game.completed && game.home.points !== null && game.away.points !== null).length;
  return finals ? { state: "ok", finals } : { state: "unreachable" };
}
