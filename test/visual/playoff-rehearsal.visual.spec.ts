// Playoff dress rehearsal (owner, 2026-12-03): every playoff round in the clubhouse, six games, then four, two and the one. The classic
// Slate and Standings shoot these rounds from their own fixtures (slate-fixtures.mjs, standings-fixtures.mjs).
import { expect, test, type Page } from "@playwright/test";
import { imagesLoaded } from "./images-loaded";
import { homeResponse, seasonSnapshotResponse } from "./standings-fixtures.mjs";
import { boardResponse } from "./slate-fixtures.mjs";
import { openClubhouse } from "./clubhouse-helpers";
import { signIn } from "./session";

const ROUNDS = [
  { label: "wild-card", home: "playoff-wildcard", board: "playoff-upcoming", games: 6, name: /WILD CARD/i },
  { label: "divisional", home: "playoff-divisional", board: "playoff-divisional-upcoming", games: 4, name: /DIVISIONAL/i },
  { label: "conference", home: "playoff-conference", board: "playoff-conference-upcoming", games: 2, name: /CONFERENCE/i },
  { label: "super-bowl", home: "playoff-superbowl", board: "playoff-superbowl-upcoming", games: 1, name: /SUPER BOWL/i },
] as const;

/** The round's standings as /api/home sends them before kickoff: everyone else's picks hidden (a lamp for each one made), only yours shown; */
function homeBefore(name: string) {
  const home = homeResponse(name);
  // Out of the race or forfeited: no picks this round.
  type Row = { id: string; picks: unknown[]; playoffEliminated?: boolean; forfeited?: boolean };
  return { ...home, rows: home.rows.map((row: Row) => (row.id === home.viewerPlayerId ? row : { ...row, picks: row.playoffEliminated || row.forfeited ? [] : row.picks.map(() => ({ label: null, isHidden: true, resultMark: "" })) })) };
}

const still = "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }";

/** Nothing on the page is wider than the screen: no sideways scroll and no box running off the right edge. */
async function fitsWidth(page: Page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const over = [...document.querySelectorAll<HTMLElement>(".clubhouse-page *")].filter((node) => {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) return false;
      // Inside a box that scrolls or clips sideways (the Big Board's table, the room's picture) and itself fits, it is fine.
      let parent = node.parentElement;
      while (parent && parent !== document.body) {
        if (getComputedStyle(parent).overflowX !== "visible" && parent.getBoundingClientRect().right <= width + 1) return false;
        parent = parent.parentElement;
      }
      return box.right > width + 1;
    }).map((node) => node.className);
    return { scroll: document.documentElement.scrollWidth - width, over: over.slice(0, 5) };
  });
}

for (const round of ROUNDS) {
  test(`playoff rehearsal, ${round.label}: the Big Board has a column a game, the ticket a row a game, no Survivor, and nothing spills at 360`, async ({ page }) => {
    await openClubhouse(page, { at: "/clubhouse#standings", homeExtra: homeBefore(round.home), scenarios: [round.board], size: { width: 360, height: 780 } });
    const board = page.getByRole("dialog", { name: "The Big Board" });
    await expect(board.locator(".club-tote table.is-playoff")).toBeVisible({ timeout: 30_000 });
    await expect(board.locator("th.club-tote-game")).toHaveCount(round.games);
    await expect(board.locator(".club-tote header")).toContainText(round.name);
    expect(await fitsWidth(page)).toEqual({ scroll: 0, over: [] });
    await page.goto("/clubhouse#slate"); await page.reload();
    const ticket = page.getByRole("dialog", { name: "Your ticket" });
    await expect(ticket.locator(".club-window-part > ol > li")).toHaveCount(round.games, { timeout: 30_000 });
    await expect(ticket.getByRole("group", { name: "What to pick" })).toHaveCount(0);   // no Pick'em / Survivor switch: Survivor ends with the regular season
    await expect(ticket.locator(".club-window").getByText("Survivor", { exact: false })).toHaveCount(0);   // (the sheet's Survivor tab stays: the season's table)
    await expect(ticket.getByRole("region", { name: "Forfeit the Pick’em season" })).toBeVisible();
    expect(await fitsWidth(page)).toEqual({ scroll: 0, over: [] });
    await ticket.getByRole("button", { name: "Close" }).click();
    const strip = page.locator(".clubhouse-page .club-room-ticket");
    await expect(strip).toBeVisible();
    expect(await fitsWidth(page)).toEqual({ scroll: 0, over: [] });
  });
}

// The classic Slate and Standings in every round at the narrowest phone: nothing scrolls sideways. (From the Super Bowl on, the week list
// holds "Conference Championships — Final", which once pushed the All games / Pool action switch off the screen.)
for (const round of ROUNDS) {
  test(`playoff rehearsal, ${round.label}: the classic Slate and Standings fit a 360 phone`, async ({ page }) => {
    const board = boardResponse(round.board);
    await page.setViewportSize({ width: 360, height: 780 });
    await signIn(page, "day", "visual-player");
    await page.route("**/api/**", (route) => route.fulfill({ status: 204, body: "" }));
    await page.route("**/api/board**", (route) => route.fulfill({ json: board }));
    await page.route("**/api/home**", (route) => route.fulfill({ json: homeResponse(round.home) }));
    await page.route("**/api/season-snapshot**", (route) => route.fulfill({ json: seasonSnapshotResponse(round.home) }));
    await page.route("**/api/profile**", (route) => route.fulfill({ json: { firstName: "Tyler", isCommissioner: false, showPoolChat: false } }));
    await page.route("https://placeholder.invalid/**", (route) => route.abort());
    await page.clock.install({ time: new Date(board.serverTime) });
    await page.goto("/board");
    await expect(page.locator(".slate-game-row")).toHaveCount(round.games, { timeout: 30_000 });
    const switches = (await page.getByRole("group", { name: "Slate display" }).boundingBox())!;
    expect(switches.x + switches.width).toBeLessThanOrEqual(360);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /standings/i }).first()).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
}

// Pictures of the rounds the other suites do not show in the clubhouse: Divisional, Conference and Super Bowl, the Big Board and the ticket.
for (const round of ROUNDS.slice(1)) {
  test(`playoff rehearsal pictures, ${round.label}, phone`, async ({ page }) => {
    await openClubhouse(page, { at: "/clubhouse#standings", homeExtra: homeBefore(round.home), scenarios: [round.board] });
    const sheet = page.locator(".club-tote:not(.club-survivor-tote)").first();
    await expect(sheet.locator("tbody tr").first()).toBeVisible({ timeout: 30_000 });
    await page.addStyleTag({ content: still });
    await page.evaluate(() => document.fonts.ready);
    await imagesLoaded(page);
    await expect(sheet).toHaveScreenshot(`playoff-rehearsal-bigboard-${round.label}-phone-390.png`, { maxDiffPixels: 60 });
    await page.goto("/clubhouse#slate"); await page.reload();
    const ticket = page.getByRole("dialog", { name: "Your ticket" });
    await expect(ticket.locator(".club-window-part > ol > li").first()).toBeVisible({ timeout: 30_000 });
    await page.addStyleTag({ content: still });
    await page.evaluate(() => document.fonts.ready);
    await imagesLoaded(page);
    await expect(page).toHaveScreenshot(`playoff-rehearsal-ticket-${round.label}-phone-390.png`, { maxDiffPixels: 60 });
    await ticket.getByRole("button", { name: "Close" }).click();
    await expect(page.locator(".clubhouse-page .club-room-ticket")).toHaveScreenshot(`playoff-rehearsal-strip-${round.label}-phone-390.png`, { maxDiffPixels: 40 });
  });
}
