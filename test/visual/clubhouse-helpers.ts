// Shared by the clubhouse specs (split by area, 2026-11-29): the sizes, the fixtures and the ways into the clubhouse.
import { expect, type Page } from "@playwright/test";
import { signIn } from "./session";
import { homeResponse, seasonSnapshotResponse } from "./standings-fixtures.mjs";
import { boardResponse } from "./slate-fixtures.mjs";


// The three sizes every clubhouse screen is built for (owner, 2026-12-12): a phone, the middle (a tablet, a small or scaled laptop window) and a desktop.
export const SIZES = { "phone-390": { width: 390, height: 844 }, "tablet-820": { width: 820, height: 1180 }, "desktop-1280": { width: 1280, height: 800 } } as const;

export type BoardRead = ReturnType<typeof boardResponse>;

/** Each player's wins added up through the week looked back on (the fixture's players p0 to p7): not the same as that week's own wins. */
export const WEEK_TOTALS = { p0: 21, p1: 18, p2: 15, p3: 12, p4: 9, p5: 6, p6: 3, p7: 0 };

/** The real clubhouse at /clubhouse: the Standings' and the Slate's own reads, served from their fixtures. */
export const sent: unknown[] = [];
export async function openClubhouse(page: Page, { theme = "day", size = SIZES["phone-390"] as { width: number; height: number }, commissioner = true, clubhouseAccess = undefined as boolean | undefined, scenarios = ["upcoming-picked"], at = "/clubhouse", homeExtra = {} as Record<string, unknown>, shapeBoard = (response: BoardRead) => response, bowl = null as Record<string, unknown> | null } = {}) {
  sent.length = 0;
  await page.setViewportSize(size);
  await signIn(page, theme);
  await page.emulateMedia({ reducedMotion: "reduce" });
  // The Slate's read, one scenario per read (the last one repeats): a pick made on the Slate shows on the second read.
  const board = boardResponse(scenarios[0]);
  let reads = 0;
  await page.route("**/api/**", (route) => route.fulfill({ status: 204, body: "" }));
  await page.route("**/api/home**", (route) => route.fulfill({ json: { ...homeResponse("regular-in"), seasonSnapshotReleased: true, ...homeExtra } }));
  // Like the real route, the Slate's read refuses without a week (bootstrap=1 asks for the default one).
  await page.route("**/api/board**", (route) => (new URL(route.request().url()).searchParams.get("bootstrap") === "1" ? route.fulfill({ json: shapeBoard(boardResponse(scenarios[Math.min(reads++, scenarios.length - 1)])) }) : route.fulfill({ status: 400, json: { error: "You must choose a week before viewing the board." } })));
  // The Season Snapshot (nine weeks), for the chalkboard's sketch and its full chart.
  await page.route("**/api/season-snapshot**", (route) => route.fulfill({ json: seasonSnapshotResponse("", 9) }));
  await page.route("**/api/board-totals**", (route) => route.fulfill({ json: { weekId: new URL(route.request().url()).searchParams.get("week"), totals: WEEK_TOTALS } }));
  await page.route("**/api/profile**", (route) => route.fulfill({ json: { firstName: "Tyler", isCommissioner: commissioner, showPoolChat: false, ...(clubhouseAccess === undefined ? {} : { clubhouseAccess }) } }));
  await page.route("**/api/trophy-room**", (route) => route.fulfill({ json: { trophies: [{ seasonYear: 2025, pickem: [{ playerId: "p0", name: "Gary" }], survivor: [{ playerId: "p1", name: "Connor" }], bowl: null }], players: [{ playerId: "p0", name: "Gary", ab: 40, h: 24, avg: 0.6, qualified: true, halfWins: 1, halfLosses: 0, pushes: 0, streaks: null }] } }));
  // A sent pick: every POST is kept so a test can read exactly what the real route would have been asked to save.
  await page.route("**/api/picks", async (route) => { sent.push(route.request().postDataJSON()); await route.fulfill({ json: { message: "saved" } }); });
  // The Bowl Pool's read, and every POST to it kept like a sent pick.
  if (bowl) await page.route("**/api/bowl-pool", async (route) => { if (route.request().method() === "POST") { sent.push(route.request().postDataJSON()); await route.fulfill({ json: { optedIn: true, saved: 1 } }); } else await route.fulfill({ json: bowl }); });
  await page.route("https://placeholder.invalid/**", (route) => route.abort());
  await page.clock.install({ time: new Date(board.serverTime) });
  await page.goto(at);
}

// History (owner, 2026-11-29): a year list just left of the week on the Big Board and the ticket, in place of the week on Survivor, and over
// Wins and Player on the Bowl sheet. Choosing an earlier year turns all four tabs to that season, every week of it a look back.
export async function openPastSeason(page: Page, size: { width: number; height: number } = SIZES["phone-390"]) {
  const asked: string[] = [];
  await openClubhouse(page, { size, at: "/clubhouse#standings", homeExtra: { seasonYear: 2026, seasons: [2026, 2025] }, bowl: bowlRead() });
  await page.route("**/api/home?season=2025", (route) => { asked.push("home"); return route.fulfill({ json: { ...homeResponse("regular-in"), seasonYear: 2025, seasons: [2026, 2025], seasonSnapshotReleased: true } }); });
  await page.route("**/api/board?bootstrap=1&season=2025**", (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("week") ?? "opening week");
    const board = boardResponse("complete-survivor");
    return route.fulfill({ json: { ...board, bootstrap: { ...board.bootstrap!, weeks: board.bootstrap!.weeks.map((week) => ({ ...week, status: "complete" })) } } });
  });
  await page.route("**/api/bowl-pool?season=2025", (route) => { asked.push("bowl"); return route.fulfill({ json: { ...bowlRead(), entryOpen: false } }); });
  const board = page.getByRole("dialog", { name: "The Big Board" });
  await expect(board.getByLabel("Change season")).toBeVisible({ timeout: 30_000 });
  return { board, asked };
}

/** Scrolled all the way along, every held (sticky) column sits flush with its scroller's left edge: nothing scrolls past to its left. */
export async function heldColumnsFlush(region: import("@playwright/test").Locator) {
  return region.evaluate((node) => {
    node.scrollLeft = node.scrollWidth;
    const edge = node.getBoundingClientRect().left + node.clientLeft;
    const held = [...node.querySelectorAll<HTMLElement>("th, td")].filter((cell) => getComputedStyle(cell).position === "sticky" && getComputedStyle(cell).left === "0px");
    return held.length > 0 && held.every((cell) => Math.abs(cell.getBoundingClientRect().left - edge) <= 1);
  });
}

/** A Bowl Pool read on the fixture's day (Sept 30): one bowl final and picked, one kicked off with no pick, two still open (one picked). */
export function bowlRead(optedIn = true) {
  const team = (id: string, name: string) => ({ id, full_name: name, short_name: name });
  return {
    optedIn, entryOpen: !optedIn, season: { championship_game_id: "g4" }, entry: optedIn ? { championship_total_guess: null } : null,
    games: [
      { id: "g1", bowl_name: "Rose Bowl Game presented by Prudential", kickoff_at: "2026-09-29T21:00:00Z", status: "final", venue_city: "Pasadena", venue_state: "CA", away_team_id: "a1", home_team_id: "h1", awayTeam: team("a1", "Indiana"), homeTeam: team("h1", "Ohio State"), away_score: 20, home_score: 27, line: { favorite_team_id: "h1", locked_spread: 3.5 } },
      { id: "g2", bowl_name: "CFP First Round", kickoff_at: "2026-09-30T15:00:00Z", status: "in_progress", venue_city: "Glendale", venue_state: "AZ", away_team_id: "a2", home_team_id: "h2", awayTeam: team("a2", "Texas Tech"), homeTeam: team("h2", "Oregon"), line: { favorite_team_id: "h2", locked_spread: 7.5 } },
      { id: "g3", bowl_name: "Snoozeville Mattress Bowl", kickoff_at: "2026-10-02T20:00:00Z", status: "scheduled", venue_city: "Boise", venue_state: "ID", away_team_id: "a3", home_team_id: "h3", awayTeam: team("a3", "Duke"), homeTeam: team("h3", "Arizona"), line: { favorite_team_id: "h3", locked_spread: 2.5 } },
      { id: "g4", bowl_name: "CFP National Championship", kickoff_at: "2026-10-05T00:30:00Z", status: "scheduled", venue_city: "Atlanta", venue_state: "GA", away_team_id: "a4", home_team_id: "h4", awayTeam: team("a4", "Miami"), homeTeam: team("h4", "Georgia"), line: { favorite_team_id: "h4", locked_spread: 2.5 } },
    ],
    ownPicks: optedIn ? [{ game_id: "g1", selected_team_id: "h1", result: "win" }, { game_id: "g4", selected_team_id: "a4", result: null }] : [],
    ownPreviewSelections: [],
    standings: [{ playerId: "p1", playerName: "Earl", wins: 1, losses: 1 }, { playerId: "p2", playerName: "Tyler", wins: 1, losses: 1, trophies: ["Bowl Pool Champion 2025"], holdsTrophy: true }],
    // Earl's picks as the Bowl Pool's read gives them: shown once a bowl kicks off, only a marker before (and a missed bowl a loss).
    publicPicks: [{ playerId: "p1", game_id: "g1", selected_team_id: "a1", result: "loss" }],
    automaticResults: [{ playerId: "p1", game_id: "g2", result: "loss" }],
    privatePickMarkers: [{ playerId: "p1", game_id: "g3" }],
  };
}

/** The Bowl Pool two bowl days in: ten bowls final (eight early ones nobody won), Earl and Tyler a win each. */
export function bowlReadPlayed() {
  const read = bowlRead();
  read.games[1] = { ...read.games[1], status: "final", away_score: 31, home_score: 20 };
  const early = Array.from({ length: 8 }, (_, i) => ({ ...read.games[0], id: `e${i}`, bowl_name: `Early Bowl ${i + 1}`, kickoff_at: `2026-09-28T${String(12 + i).padStart(2, "0")}:00:00Z` }));
  read.games = [...early, ...read.games];
  read.publicPicks = [
    { playerId: "p1", game_id: "g1", selected_team_id: "a1", result: "loss" }, { playerId: "p2", game_id: "g1", selected_team_id: "h1", result: "win" },
    { playerId: "p1", game_id: "g2", selected_team_id: "a2", result: "win" }, { playerId: "p2", game_id: "g2", selected_team_id: "h2", result: "loss" },
  ];
  read.automaticResults = [];
  return read;
}
