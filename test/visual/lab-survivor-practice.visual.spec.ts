import { expect, test, type Page } from "@playwright/test";
import { holdStill, imagesLoaded } from "./images-loaded";
import { signIn } from "./session";
import { homeResponse } from "./standings-fixtures.mjs";
import { boardResponse } from "./slate-fixtures.mjs";

// The Commissioner's Survivor practice ticket in the Workshop Lab (owner, 2026-12-03): this week's games on the Survivor half of the real
// ticket, the teams used in earlier practice weeks marked, and the practice season under it. Saved apart from the pool, never to /api/picks.
const PRACTICE = [
  { weekId: "w2", week: "Week 2", teamId: "kc", team: "KC", result: "W" },
  { weekId: "w3", week: "Week 3", teamId: "pit", team: "PIT", result: "L" },
];

async function openPractice(page: Page, { theme = "day", width = 390, height = 844, scenario = "upcoming-picked", picks = PRACTICE }: { theme?: string; width?: number; height?: number; scenario?: string; picks?: unknown[] } = {}) {
  const saved: unknown[] = [];
  const posted: string[] = [];
  await page.setViewportSize({ width, height });
  await signIn(page, theme);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => window.localStorage.setItem("commissioner-dial-hint", "3"));
  const board = boardResponse(scenario);
  await page.route("**/api/**", (route) => { if (route.request().method() !== "GET") posted.push(new URL(route.request().url()).pathname); return route.fulfill({ status: 204, body: "" }); });
  await page.route("**/api/profile**", (route) => route.fulfill({ json: { firstName: "Tyler", isCommissioner: true, showPoolChat: false } }));
  await page.route("**/api/home**", (route) => route.fulfill({ json: homeResponse("regular-in") }));
  await page.route("**/api/board**", (route) => route.fulfill({ json: board }));
  await page.route("**/api/admin/survivor-practice", async (route) => {
    if (route.request().method() === "PUT") { saved.push(route.request().postDataJSON()); return route.fulfill({ json: { ok: true } }); }
    return route.fulfill({ json: { picks } });
  });
  await page.route("https://placeholder.invalid/**", (route) => route.abort());
  await page.clock.install({ time: new Date(board.serverTime) });
  await page.goto("/admin/workshop/lab?try=practice");
  await expect(page.getByRole("region", { name: "Survivor", exact: true })).toBeVisible({ timeout: 30_000 });
  return { saved, posted };
}

for (const [label, width, height] of [["phone-390", 390, 844], ["desktop-1280", 1280, 800]] as const) {
  test(`Lab Survivor practice ticket day at ${label}`, async ({ page }) => {
    await openPractice(page, { width, height });
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } .mobile-primary-nav { visibility: hidden !important; } .cw-dial { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
    await imagesLoaded(page);
    await holdStill(page, page.getByRole("region", { name: "Survivor practice" }));
    await expect(page.getByRole("region", { name: "Survivor practice" })).toHaveScreenshot(`lab-survivor-practice-day-${label}.png`, { maxDiffPixels: 60 });
  });
}

test("the practice ticket is Survivor alone: used teams are marked by week, a pick is saved to practice only, never to the pool", async ({ page }) => {
  const { saved, posted } = await openPractice(page);
  // No Pick'em: no Pick 1 / Pick 2 lines or the Pick'em / Survivor switch, only the Survivor line.
  await expect(page.getByRole("group", { name: "What to pick" })).toHaveCount(0);
  // Nor the All games / Pool action switch: practice is one player's ticket, with no pool in it.
  await expect(page.getByRole("group", { name: "Games shown" })).toHaveCount(0);
  const ticket = page.getByRole("region", { name: "Your ticket" });
  await expect(ticket.getByText("Pick 1")).toHaveCount(0);
  await expect(ticket.getByText("Survivor")).toBeVisible();
  // The teams used in earlier practice weeks say which week, and cannot be picked.
  const pit = page.getByRole("region", { name: "Survivor", exact: true }).getByRole("button", { name: "Pittsburgh Steelers" });
  await expect(pit).toContainText("USED WK 3");
  await expect(pit).toBeDisabled();
  // The practice season, a lamp a week.
  const season = page.getByRole("list", { name: "Your practice season" });
  await expect(season.getByRole("img", { name: "Week 2, KC: won" })).toBeVisible();
  await expect(season.getByRole("img", { name: "Week 3, PIT: lost" })).toBeVisible();
  // Pick a free team and send: one save to the practice route with that team, and nothing posted anywhere else.
  await page.getByRole("region", { name: "Survivor", exact: true }).getByRole("button", { name: "Cleveland Browns" }).click();
  await page.getByRole("button", { name: "Save picks" }).click();
  await expect.poll(() => saved).toEqual([{ weekId: expect.any(String), gameId: "g0", teamId: "cle" }]);
  expect(posted.filter((path) => path !== "/api/admin/survivor-practice")).toEqual([]);
});

// The Big Board under the practice ticket: the real board of the week with the practice team in your own Survivor cell, so the column can
// be checked through a week while you are out of the real Survivor (owner, 2026-12-04). The pool shows you OUT; practice keeps you playing.
const THIS_WEEK = (team: string, result: string | null) => [...PRACTICE, { weekId: "week-5", week: "Week 5", teamId: team.toLowerCase(), team, result }];
const BOARD_STATES: Array<[string, string, unknown[], RegExp]> = [
  ["no-pick", "upcoming-no-survivor", PRACTICE, /^Survivor: not picked/],
  ["before-kickoff", "upcoming-no-survivor", THIS_WEEK("NE", null), /^New England Patriots$/],
  ["live", "live-no-survivor", THIS_WEEK("NE", null), /^New England Patriots$/],
  ["won", "complete-no-survivor", THIS_WEEK("NE", "W"), /^New England Patriots, Survivor win$/],
  ["lost", "complete-no-survivor", THIS_WEEK("BUF", "L"), /^Buffalo Bills, Survivor loss$/],
];
for (const [state, scenario, picks, cell] of BOARD_STATES) {
  test(`Lab Survivor practice Big Board, ${state}: your Survivor cell follows the practice pick, day at phone-390`, async ({ page }) => {
    await openPractice(page, { scenario, picks });
    const board = page.getByRole("region", { name: "Big Board with your practice pick" });
    const you = board.locator("tbody tr.is-you");
    await expect(you).toHaveCount(1);
    // Your own cell, never OUT while practising; a team chosen shows its logo, lit won or lost once its game is final.
    await expect(you.getByText("OUT", { exact: true })).toHaveCount(0);
    if (state === "no-pick") await expect(you.getByRole("button", { name: cell })).toBeVisible();
    else await expect(you.getByRole("img", { name: cell })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } .mobile-primary-nav { visibility: hidden !important; } .cw-dial { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
    await imagesLoaded(page);
    await holdStill(page, board);
    await expect(board).toHaveScreenshot(`lab-survivor-practice-board-${state}-day-phone-390.png`, { maxDiffPixels: 60 });
  });
}
