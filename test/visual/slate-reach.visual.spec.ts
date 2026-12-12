// The classic Slate within reach (audit A4, 2026-12-12): a team's name, the x that takes a pick off the receipt and the week list are each
// 44 tall to the finger, however small they look; FULL TICKET, squeezed between the receipt's title and Submit, is at least 30.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signIn } from "./session";
import { boardResponse } from "./slate-fixtures.mjs";

async function openSlate(page: Page, scenario: string) {
  const board = boardResponse(scenario);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "day", "visual-player");
  await page.route("**/api/**", (route) => route.fulfill({ status: 204, body: "" }));
  await page.route("**/api/board**", (route) => route.fulfill({ json: board }));
  await page.route("**/api/profile**", (route) => route.fulfill({ json: { firstName: "Tyler", isCommissioner: false, showPoolChat: false } }));
  await page.route("https://placeholder.invalid/**", (route) => route.abort());
  await page.clock.install({ time: new Date(board.serverTime) });
  await page.goto("/board");
  await expect(page.locator(".slate-game-row").first()).toBeVisible({ timeout: 30_000 });
}

/** How tall a control is to the finger: from its middle, how far up and down a press still lands on it (its unseen edges included). */
async function reach(control: Locator) {
  await control.scrollIntoViewIfNeeded();
  return control.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const lands = (y: number) => { const hit = document.elementFromPoint(x, y); return Boolean(hit && (hit === node || node.contains(hit))); };
    let top = box.top + box.height / 2, bottom = top;
    while (top > 0 && lands(top - 1)) top -= 1;
    while (bottom < innerHeight && lands(bottom + 1)) bottom += 1;
    return Math.round(bottom - top + 1);
  });
}

test("on the classic Slate every team, the week list and FULL TICKET are easy to press", async ({ page }) => {
  await openSlate(page, "upcoming-unpicked");
  const teams = page.locator("button.slate-team-side:not(:disabled)");
  await expect(teams.first()).toBeVisible();
  for (const team of (await teams.all()).slice(0, 6)) expect(await reach(team), await team.innerText()).toBeGreaterThanOrEqual(44);
  expect(await reach(page.locator("#week-selector"))).toBeGreaterThanOrEqual(44);
  expect(await reach(page.locator('a[href$="#my-ticket"]').first())).toBeGreaterThanOrEqual(30);
});

test("the x that takes a pick off the receipt is 44 tall to the finger", async ({ page }) => {
  await openSlate(page, "upcoming-picked");
  const removes = page.getByRole("button", { name: /^Remove / });
  await expect(removes.first()).toBeVisible();
  for (const remove of await removes.all()) expect(await reach(remove)).toBeGreaterThanOrEqual(44);
});
