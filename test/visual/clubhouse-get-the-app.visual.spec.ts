// The clubhouse's Get the app (owner, 2026-12-05, option C1): on a phone without the app, a gold dot before the name and "Get the app" first in
// the name menu, opening picture steps for that phone. No navy "Add to your Home Screen" bar in the clubhouse (the classic pages keep it).
import { expect, test, type Page } from "@playwright/test";
import { holdStill } from "./images-loaded";
import { SIZES, openClubhouse } from "./clubhouse-helpers";

const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const still = "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }";

async function openSteps(page: Page, theme: string, size: { width: number; height: number } = SIZES["phone-390"]) {
  await openClubhouse(page, { at: "/clubhouse#app", theme, size });
  const sheet = page.getByRole("dialog", { name: "Get the app" });
  await expect(sheet.getByRole("heading", { name: "APP", exact: true })).toBeVisible({ timeout: 30_000 });
  await page.addStyleTag({ content: still });
  await page.waitForTimeout(400);
  return sheet;
}

test.describe("on an iPhone in Safari", () => {
  test.use({ userAgent: IPHONE_SAFARI });

  test("the name carries a gold dot, the name menu starts with Get the app, which opens its pop-up, and the navy bar stays out of the clubhouse", async ({ page }) => {
    await openClubhouse(page);
    await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("[data-home-screen='banner']")).toHaveCount(0);
    const account = page.getByRole("navigation", { name: "Account navigation" });
    await expect(account.locator(".club-app-dot")).toHaveCount(1);
    await account.getByRole("button", { name: /Tyler/ }).click();
    const item = page.getByRole("menuitem", { name: "Get the app" });
    await expect(item).toBeVisible();
    await page.addStyleTag({ content: still });
    await holdStill(page);
    await expect(page).toHaveScreenshot("clubhouse-get-the-app-menu-phone-390.png", { clip: { x: 0, y: 0, width: 390, height: 300 }, maxDiffPixels: 20 });
    await item.click();
    await expect(page).toHaveURL(/\/clubhouse#app$/);
    await expect(page.getByRole("dialog", { name: "Get the app" }).getByText("Tap the Share button")).toBeVisible({ timeout: 30_000 });
  });

  for (const theme of ["day", "night"]) {
    test(`Get the app walks an iPhone through Share, Add to Home Screen, Add and opening it, a drawing for each tap, by ${theme}`, async ({ page }) => {
      const sheet = await openSteps(page, theme);
      await expect(sheet.locator(".club-app-step")).toHaveCount(4);
      await expect(sheet.getByText("Scroll down, tap Add to Home Screen")).toBeVisible();
      await expect(page).toHaveScreenshot(`clubhouse-get-the-app-iphone-${theme}-phone-390.png`, { maxDiffPixels: 40 });
      await sheet.locator(".club-app-step").last().scrollIntoViewIfNeeded();
      await holdStill(page);
      await expect(page).toHaveScreenshot(`clubhouse-get-the-app-iphone-end-${theme}-phone-390.png`, { maxDiffPixels: 40 });
    });
  }
});

test.describe("on an Android phone in Chrome", () => {
  test.use({ userAgent: ANDROID_CHROME });
  test("Get the app walks it through the ⋮ menu, Add to Home screen and Install", async ({ page }) => {
    const sheet = await openSteps(page, "day");
    await expect(sheet.getByText("Tap the menu button ⋮")).toBeVisible();
    await expect(page).toHaveScreenshot("clubhouse-get-the-app-android-phone-390.png", { maxDiffPixels: 40 });
  });
});

test("on a computer there is no dot and no Get the app in the name menu, and its pop-up says the app is for phones", async ({ page }) => {
  await openClubhouse(page, { size: SIZES["desktop-1280"] });
  await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
  const account = page.getByRole("navigation", { name: "Account navigation" });
  await expect(account.locator(".club-app-dot")).toHaveCount(0);
  await page.locator(".account-menu-button:visible").first().click();
  await expect(page.locator("[role=menuitem]:visible", { hasText: "Sign out" })).toHaveCount(1);
  await expect(page.getByRole("menuitem", { name: "Get the app" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  const sheet = await openSteps(page, "day", SIZES["desktop-1280"]);
  await expect(sheet.getByText("The app is for phones.", { exact: false })).toBeVisible();
  await expect(page).toHaveScreenshot("clubhouse-get-the-app-computer-desktop-1280.png", { maxDiffPixels: 40 });
});
