// The Season Snapshot's data: its shapes, the frozen colour order, the settings it remembers, and the shared loader.
import { fetchWithSession } from "@/lib/auth-session";

export type SnapshotPreset = "top5" | "me-top5" | "all" | "none";
export type Player = { id: string; firstName: string; wins: number; eliminated?: boolean };
export type Week = { id: string; label: string; day?: string; roundDays?: number; complete: boolean; scores: Array<{ playerId: string; wins: number }> };
export type Snapshot = { regular: Week[]; playoffs: Week[]; colorOrder?: string[] };
export type Range = "all" | "six";

// Eleven validated hues (lightness, chroma, and color-blind separation pass on
// the cream surface). Their order was shuffled three times with a secure random
// source on 2026-09-29 and then frozen, so nobody's color is picked on purpose.
// Players take colors in the order they joined the pool and keep them for good.
// Contrast is under 3:1 for a few hues, so identity never depends on color
// alone: every line has a named key entry and hover highlights one player.
const paperPalette = [
  "#1baf7a", "#2a78d6", "#eb6834", "#e34948", "#00a3c4", "#e87ba4",
  "#eda100", "#b13fd0", "#4a3aa7", "#8ab800", "#008300",
];

// The chalkboard's chalk: the same order of hues, toned for the dark slate and checked there (2026-11-21) so every pair of the first
// eight stays apart, for normal and color-blind eyes alike (each at least 15 and 8 apart in OKLab x100). The last three are spares.
const chalkPalette = [
  "#1f9a6a", "#2452c4", "#f2922a", "#b51f30", "#44cfee", "#e85ba6",
  "#d4dc3a", "#a184f7", "#f4efe2", "#c8a27c", "#7fe0c4",
];

/** Permanent colors: join order first, then anyone the order does not list. `chalk` gives each person their chalkboard tone. */
export function snapshotColors(standings: Player[], colorOrder: string[] = [], chalk = false) {
  const palette = chalk ? chalkPalette : paperPalette;
  // Keep every listed id, including players who are no longer active, so the
  // slots of everyone after them never shift.
  const known = colorOrder;
  const extras = [...standings].filter((player) => !known.includes(player.id)).sort((a, b) => a.firstName.localeCompare(b.firstName)).map((player) => player.id);
  return new Map([...known, ...extras].map((id, index) => [id, palette[index % palette.length]]));
}

// Chart choices are remembered on this device. Storage can be unavailable
// (private browsing), in which case the defaults simply apply each time.
export const RANGE_KEY = "pickem.seasonSnapshot.range";
export const VIEW_KEY = "pickem.seasonSnapshot.view";
export const POOL_KEY = "pickem.seasonSnapshot.pool";
export const hiddenKey = (phase: "regular" | "playoffs" | "bowl") => `pickem.seasonSnapshot.hidden.${phase}`;
export function readSetting(key: string) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
export function saveSetting(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* not remembered; defaults apply */ }
}

/**
 * The Season Snapshot's read, shared: the clubhouse chalkboard and its full chart ask for the same standings once, not twice. A read is
 * kept for the standings it was made for (`refreshKey`), so it is read again only once a result changes them; a failed read is forgotten.
 */
const reads = new Map<string, Promise<Snapshot>>();
export function loadSeasonSnapshot(refreshKey: string): Promise<Snapshot> {
  const known = reads.get(refreshKey);
  if (known) return known;
  const read = (async () => {
    const response = await fetchWithSession("/api/season-snapshot");
    const payload = await response.json() as Snapshot & { error?: string };
    if (!response.ok) throw new Error(payload.error ?? "Season Snapshot could not be loaded.");
    const data = { regular: payload.regular ?? [], playoffs: payload.playoffs ?? [], colorOrder: payload.colorOrder ?? [] };
    saveSetting(SNAPSHOT_KEY, JSON.stringify(data));
    return data;
  })();
  reads.clear();
  reads.set(refreshKey, read);
  read.catch(() => { if (reads.get(refreshKey) === read) reads.delete(refreshKey); });
  return read;
}

/** What the standings rows say about the chart: when any of it changes, a week may have settled, so the chart is read again. */
export const snapshotRefreshKey = (rows: Array<{ id: string; wins: number; picks: Array<{ resultMark: string }> }>) => rows.map((row) => `${row.id}:${row.wins}:${row.picks.map((pick) => pick.resultMark).join(",")}`).join("|");

// The last chart is kept on the device so turning the pad over shows it at once
// while the current one loads behind it. A saved copy is only a head start: it
// is replaced as soon as fresh data arrives, and ignored if it is malformed.
const SNAPSHOT_KEY = "pickem.seasonSnapshot.last";
export function readSavedSnapshot(): Snapshot | null {
  const saved = readSetting(SNAPSHOT_KEY);
  if (!saved) return null;
  try {
    const value = JSON.parse(saved) as Partial<Snapshot>;
    if (Array.isArray(value.regular) && Array.isArray(value.playoffs)) {
      return { regular: value.regular, playoffs: value.playoffs, colorOrder: Array.isArray(value.colorOrder) ? value.colorOrder : [] };
    }
  } catch { /* ignore a damaged copy */ }
  return null;
}

/** The "6 Wk" view shows exactly this many weeks and scrolls a week at a time. */
export const WINDOW_WEEKS = 6;
