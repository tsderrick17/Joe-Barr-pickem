import { expect, test, type Page } from "@playwright/test";
import { bowlResponse } from "./standings-fixtures.mjs";

// The Bowl Pool's player flow, driven in a real browser against a server that remembers what it was sent: claim a seat, choose teams, submit, opt out.
// These replace a test that matched the page's source text; no screenshots are compared here.
const NOW = "2026-12-12T15:00:00Z";   // the bowl season is about to start: entry is open

async function open(page: Page, initial: { optedIn: boolean; noLines?: boolean; width?: number; height?: number; now?: string }) {
  const state = { optedIn: initial.optedIn, saved: [] as Array<{ gameId: string; side: string }>, posts: [] as Array<{ optedIn: boolean; selections: Array<{ gameId: string; teamId: string; side: string }>; championshipTotalGuess: number | null }> };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const expiresAt = Math.floor(Date.parse("2099-01-01T00:00:00Z") / 1000);
  const accessToken = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: "p2", exp: expiresAt, role: "authenticated" })}.visual`;
  const session = { access_token: accessToken, refresh_token: "visual", token_type: "bearer", expires_in: 3600, expires_at: expiresAt, user: { id: "p2", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } };
  await page.addInitScript((value) => { window.localStorage.setItem("sb-placeholder-auth-token", value); window.localStorage.setItem("pickem-theme", "day"); }, JSON.stringify(session));
  await page.setViewportSize({ width: initial.width ?? 390, height: initial.height ?? 900 });
  await page.route("**/api/**", (route) => route.fulfill({ status: 204, body: "" }));
  await page.route("**/api/bowl-pool**", (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      state.posts.push(body);
      state.optedIn = body.optedIn;
      return route.fulfill({ json: { ok: true } });
    }
    const json = bowlResponse({ optedIn: state.optedIn, entryOpen: true });
    // Before the lines are in (the morning the matchups are announced): no game has a line or a favourite yet.
    if (initial.noLines) for (const game of json.games as Array<{ line: unknown }>) game.line = null;   // fresh copies each call
    return route.fulfill({ json });
  });
  await page.route("**/api/profile**", (route) => route.fulfill({ json: { firstName: "Tyler", isCommissioner: false, showPoolChat: false } }));
  await page.route("**/api/pool-chat**", (route) => route.fulfill({ json: { messages: [] } }));
  await page.route("https://placeholder.invalid/**", (route) => route.abort());
  await page.clock.install({ time: new Date(initial.now ?? NOW) });
  await page.goto("/bowl-pool");
  return state;
}

test("claiming a seat opens the selection card, choosing and submitting saves the picks, and opting out takes the seat back", async ({ page }) => {
  const state = await open(page, { optedIn: false });
  await expect(page.getByRole("heading", { name: "Claim your seat in the Bowl Pool" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#bowl-selections")).toHaveCount(0);   // nothing to pick until the seat is claimed

  await page.getByRole("button", { name: "CLAIM YOUR SEAT" }).click();
  await expect(page.locator("#bowl-selections")).toBeVisible();
  await expect.poll(() => state.posts.length).toBe(1);
  expect(state.posts[0].optedIn).toBe(true);

  await page.locator("#bowl-selections button[aria-label^='Select favorite team']").first().click();
  await expect(page.getByText(/CHANGED · SUBMIT TO SAVE/)).toBeVisible();   // the receipt says the choice is not saved yet
  await page.getByRole("button", { name: "SUBMIT" }).click();
  await expect.poll(() => state.posts.length).toBe(2);
  expect(state.posts[1].optedIn).toBe(true);
  expect(state.posts[1].selections.length, "the chosen team is sent").toBe(1);
  expect(state.posts[1].selections[0].side).toBe("favorite");
  await expect(page.getByText(/CHANGED · SUBMIT TO SAVE/)).toHaveCount(0);   // saved

  await page.getByRole("button", { name: "Opt out" }).click();
  await expect.poll(() => state.posts.length).toBe(3);
  expect(state.posts[2].optedIn).toBe(false);
  expect(state.posts[2].selections, "opting out sends no picks").toEqual([]);
  await expect(page.getByRole("heading", { name: "Claim your seat in the Bowl Pool" })).toBeVisible();
});

// Owner, 2026-12-06: before the lines were in, both boxes showed the away team ("Kennesaw St" against "Kennesaw St") and the underdog box
// saved the away team too. The two boxes are always the game's two teams, and each sends its own team.
test("before the lines are in, the two boxes are the game's two different teams, and the right-hand one saves the home team", async ({ page }) => {
  const state = await open(page, { optedIn: true, noLines: true });
  await expect(page.locator("#bowl-selections")).toBeVisible({ timeout: 30_000 });
  const game = (bowlResponse({ optedIn: true, entryOpen: true }).games as Array<{ id: string; away_team_id: string; home_team_id: string }>)[0];
  const left = page.locator("#bowl-selections button[aria-label^='Select favorite team']").first();
  const right = page.locator("#bowl-selections button[aria-label^='Select underdog team']").first();
  expect(await left.getAttribute("title")).not.toBe(await right.getAttribute("title"));
  await right.click();
  await page.getByRole("button", { name: "SUBMIT" }).click();
  await expect.poll(() => state.posts.length).toBe(1);
  expect(state.posts[0].selections).toEqual([{ gameId: game.id, teamId: game.home_team_id, side: "underdog" }]);
});

// Owner, 2026-12-16 (as the clubhouse's Picks): the page opens at the next bowl to kick off, just under what stays pinned at the top (on a
// phone the tabs and the receipt, on a wider screen the receipt). The first bowl here is final, so it opens at the second; with the second
// on (an hour after its kickoff), at the third. A short screen, so six bowls leave room to scroll that far (a real season has forty).
for (const [width, now, next] of [[390, undefined, 1], [820, undefined, 1], [1280, undefined, 1], [390, "2026-12-20T19:00:00Z", 2]] as const) {
  test(`the page opens at the next bowl to kick off (${width} wide${now ? ", one on now" : ""})`, async ({ page }) => {
    await open(page, { optedIn: true, width, height: 520, now });
    const rows = page.locator("#bowl-selections [data-bowl-game]");
    await expect(rows.nth(1)).toBeVisible({ timeout: 30_000 });
    const place = () => page.evaluate((index) => {
      const pinned = [...document.querySelectorAll<HTMLElement>(".mobile-primary-nav, .bowl-receipt-frame")].filter((node) => node.offsetHeight > 0).reduce((lowest, node) => Math.max(lowest, node.getBoundingClientRect().bottom), 0);
      const tops = [...document.querySelectorAll<HTMLElement>("#bowl-selections [data-bowl-game]")].map((row) => row.getBoundingClientRect().top);
      return { justUnder: Math.abs(tops[index] - pinned - 8) <= 2, firstHidden: tops[index - 1] < pinned };   // 8px under, give or take a part-pixel border
    }, next);
    await expect.poll(place).toEqual({ justUnder: true, firstHidden: true });
    // Once: the player scrolling back up stays put.
    await page.mouse.move(100, 500);
    await page.mouse.wheel(0, -3000);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await page.waitForTimeout(1800);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
}
