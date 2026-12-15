// The clubhouse's front door (owner, 2026-12-05, option A): on a device whose clubhouse switch is up, the sign-in page is a card of the
// ticket's paper over the blurred room, the PIN in four big boxes and a walnut Come in. The classic sign-in is pictured in account.visual.spec.ts.
import { expect, test, type Page } from "@playwright/test";
import { holdStill, imagesLoaded } from "./images-loaded";
import { settleNetwork } from "./session";

async function openDoor(page: Page, theme: string, width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript((mode) => { window.localStorage.setItem("pickem-theme", mode as string); window.localStorage.setItem("pickem-clubhouse-mode", "on"); }, theme);
  await page.route("**/api/**", (route) => route.fulfill({ status: 204, body: "" }));
  await page.route("https://placeholder.invalid/auth/**", (route) => route.abort());
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Come in" })).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  await imagesLoaded(page);
  await settleNetwork(page);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
}

for (const [theme, label, width] of [["day", "phone-390", 390], ["night", "phone-390", 390], ["day", "desktop-1280", 1280]] as const) {
  test(`the front door, two digits in, by ${theme} at ${label}`, async ({ page }) => {
    await openDoor(page, theme, width);
    await page.locator("#pin").fill("12");
    await page.locator("#pin").focus();
    await holdStill(page);
    await expect(page).toHaveScreenshot(`clubhouse-front-door-${theme}-${label}.png`, { maxDiffPixels: 40 });
  });
}

test("the front door's four boxes are the one PIN field: a tap on a box types into it, each digit fills a box, the fourth opens Come in", async ({ page }) => {
  await openDoor(page, "day", 390);
  await expect(page.getByText("Enter Lead Pipe Locks")).toBeHidden();
  await expect(page.getByText("Forgot it? Ask Tyler.")).toBeVisible();
  const boxes = page.locator(".club-door-cells span");
  await expect(boxes).toHaveCount(4);
  const third = (await boxes.nth(2).boundingBox())!;
  await page.mouse.click(third.x + third.width / 2, third.y + third.height / 2);
  await expect(page.locator("#pin")).toBeFocused();
  await page.keyboard.type("483");
  await expect(boxes.nth(2)).toHaveText("•");
  await expect(boxes.nth(3)).toHaveText("");
  await expect(page.getByRole("button", { name: "Come in" })).toBeDisabled();
  await page.keyboard.type("9");
  await expect(page.getByRole("button", { name: "Come in" })).toBeEnabled();
});

test("with the clubhouse switch down the sign-in page is the classic one", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/**", (route) => route.fulfill({ status: 204, body: "" }));
  await page.route("https://placeholder.invalid/auth/**", (route) => route.abort());
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Enter Lead Pipe Locks" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Come in")).toBeHidden();
  await expect(page.locator(".club-door-cells")).toBeHidden();
  await expect(page.getByText("Forgot it? Ask Tyler.")).toBeHidden();
});
