// The clubhouse between seasons (audit O1, mockups approved 2026-12-12). The off-season: your ticket is the season's final, the champions
// in gold, and its stub opens the Trophy Room; the Big Board reads "2026 · FINAL" and the lines board says when the pool is back. The
// preseason: the new season's ticket, its places waiting even before the schedule is in, the Big Board on Week 1's kickoff.
import { expect, test, type Page } from "@playwright/test";
import { imagesLoaded } from "./images-loaded";
import { homeResponse } from "./standings-fixtures.mjs";
import { openClubhouse, SIZES } from "./clubhouse-helpers";

const still = "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }";
const TITLES: Record<string, string[]> = { p0: ["'26-27 Pick'em Champion"], p2: ["'26-27 Bowl Pool Champion"] };
const offSeason = () => {
  const home = homeResponse("off-season");
  return { ...home, seasonYear: 2026, survivorChampionName: "Walt", rows: home.rows.map((row: { id: string }) => ({ ...row, trophies: TITLES[row.id] ?? [] })) };
};
const preseason = () => {
  const home = homeResponse("regular-in");
  return { ...home, seasonYear: 2027, week: "Week 1", weekStatus: "upcoming", serverTime: "2027-08-12T18:00:00Z", rows: home.rows.map((row: object) => ({ ...row, wins: 0 })) };
};
const noSchedule = <T extends { games: unknown[]; myPicks: unknown[] }>(board: T) => ({ ...board, games: [], myPicks: [], serverTime: "2027-08-12T18:00:00Z" });

async function inRoom(page: Page) {
  await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
  await page.addStyleTag({ content: still });
  await imagesLoaded(page);
}
const ticket = (page: Page) => page.locator(".club-room-ticket");

test("the off-season's ticket is the season's final: the champions, and it opens the Trophy Room", async ({ page }) => {
  await openClubhouse(page, { homeExtra: offSeason(), scenarios: ["off-season"] });
  await inRoom(page);
  await expect(ticket(page).locator(".slip-title")).toHaveText(/2026 season\s*FINAL/);
  const names = homeResponse("off-season").rows.map((row: { firstName: string }) => row.firstName);
  await expect(ticket(page).locator(".slip-place")).toHaveText([`${names[0]}PICK'EM`, "WaltSURVIVOR", `${names[2]}BOWL POOL`]);
  await expect(page.locator(".club-room-screen.is-board header b")).toHaveText("2026 · FINAL");
  await expect(page.locator(".club-room-message")).toHaveText(/SEE YOU IN\s*SEPTEMBER\s*2027 SEASON/);
  await ticket(page).click();
  await expect(page.getByRole("dialog", { name: "Trophy Room" })).toBeVisible();
});

test("the preseason before the schedule is in: a ticket of places waiting, the Big Board on Week 1", async ({ page }) => {
  await openClubhouse(page, { homeExtra: preseason(), scenarios: ["upcoming-unpicked"], shapeBoard: noSchedule });
  await inRoom(page);
  await expect(ticket(page).locator(".slip-title")).toHaveText(/2027 · Week 1\s*YOUR TICKET/);
  await expect(ticket(page).locator(".slip-place")).toHaveText(["Pick 1SOON", "Pick 2SOON", "SurvivorSOON"]);
  await expect(page.locator(".club-room-screen.is-board header b")).toHaveText("2027 · WEEK 1");
  await expect(page.locator(".club-room-leader")).toHaveText(/KICKOFF\s*SOON/);
  await expect(page.locator(".club-room-message")).toHaveText(/WEEK 1\s*COMING SOON/);
});

for (const [name, theme, size] of [["off-season", "day", "phone-390"], ["off-season", "night", "phone-390"], ["off-season", "day", "desktop-1280"], ["preseason", "day", "phone-390"], ["preseason", "day", "desktop-1280"]] as const) {
  test(`the clubhouse in the ${name}, ${theme}, ${size}`, async ({ page }) => {
    await openClubhouse(page, name === "off-season"
      ? { theme, size: SIZES[size], homeExtra: offSeason(), scenarios: ["off-season"] }
      : { theme, size: SIZES[size], homeExtra: preseason(), scenarios: ["upcoming-unpicked"], shapeBoard: noSchedule });
    await inRoom(page);
    await expect(page).toHaveScreenshot(`clubhouse-${name}-${theme}-${size}.png`, { maxDiffPixels: 40 });
  });
}
