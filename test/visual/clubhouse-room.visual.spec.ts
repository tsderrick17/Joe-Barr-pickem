// The clubhouse room: the picture, its boards, lights, chalkboard, Notifications, and who is let in.
import { expect, test } from "@playwright/test";
import { holdStill, imagesLoaded } from "./images-loaded";

import { SIZES, type BoardRead, openClubhouse } from "./clubhouse-helpers";
import { seasonSnapshotResponse } from "./standings-fixtures.mjs";
import { drawBounce, drawSpring, LAUNCH, OPEN_BOUNCE, SNAP } from "../../src/lib/springs";


for (const [label, size] of Object.entries(SIZES)) {
  for (const theme of label === "phone-390" ? ["day", "night"] : ["day"]) {
    test(`the clubhouse fills the screen with the room, the real boards in it, at ${label} by ${theme}`, async ({ page }) => {
      await openClubhouse(page, { theme, size });
      const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
      await expect(room).toBeVisible({ timeout: 30_000 });
      await page.evaluate(() => document.fonts.ready);
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
      await imagesLoaded(page);
      // The room covers the whole screen under the site's bar: as wide as the screen at least, and as tall as what is left.
      const stage = (await page.locator(".club-room-stage").boundingBox())!;
      expect(stage.width).toBe(size.width);
      expect(Math.abs(stage.y + stage.height - size.height)).toBeLessThanOrEqual(1);
      const above = await page.locator("main").evaluate((main) => main.previousElementSibling?.getBoundingClientRect().bottom ?? 0);
      expect(stage.y).toBeGreaterThanOrEqual(above - 1);
      // Every name plate is on screen.
      const plates = await room.locator(".club-room-tag").evaluateAll((tags) => tags.map((tag) => ({ box: tag.getBoundingClientRect(), text: tag.textContent })).map(({ box, text }) => ({ text, left: box.left, right: box.right })));
      for (const plate of plates) { expect(plate.left).toBeGreaterThanOrEqual(0); expect(plate.right).toBeLessThanOrEqual(size.width); }
      await holdStill(page);
      await expect(page).toHaveScreenshot(`clubhouse-room-${theme}-${label}.png`, { maxDiffPixels: 40 });
    });
  }
}

test("with a line locked, the key gives each colour its own line, the label beside its words, the two lines starting together", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["live-mixed-locks"], at: "/clubhouse#slate" });
  const key = page.getByRole("dialog", { name: "Your ticket" }).locator(".club-line-key");
  await expect(key).toContainText("White line:", { timeout: 30_000 });
  // Each label starts the line its words are on: never a label left at the end of one line with its words on the next.
  const apart = await key.locator("b").evaluateAll((labels) => labels.map((label) => {
    const range = document.createRange();
    const words = label.parentElement!.lastChild!;   // the words after the label (its own text node)
    range.setStart(words, 0); range.setEnd(words, 1);
    return Math.abs(range.getBoundingClientRect().top - label.getBoundingClientRect().top) > 4;
  }));
  expect(apart).toEqual([false, false]);
  // The two lines start at the same left edge: gold right above white.
  const lefts = await key.locator("b").evaluateAll((labels) => labels.map((label) => Math.round(label.getBoundingClientRect().left)));
  expect(lefts[0]).toBe(lefts[1]);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(key).toHaveScreenshot("clubhouse-ticket-line-key-locked-phone-390.png", { maxDiffPixels: 20 });
});

test("the switch is a mode: up, opening the app lands in the clubhouse; down, it does not", async ({ page }) => {
  await openClubhouse(page, { at: "/board" });
  const nav = page.getByRole("navigation", { name: "Account navigation" });
  await nav.getByRole("link", { name: "Clubhouse view" }).click();
  await expect(page).toHaveURL(/\/clubhouse$/, { timeout: 30_000 });
  await page.goto("/");   // the app's front door
  await expect(page).toHaveURL(/\/clubhouse$/, { timeout: 30_000 });
  await nav.getByRole("link", { name: "Classic view" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Standings", level: 1 })).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/$/);
});

test("with the switch up, opening the app goes straight to the clubhouse without waiting for the account (the Standings never show first)", async ({ page }) => {
  await openClubhouse(page, { at: "/board" });
  await page.evaluate(() => window.localStorage.setItem("pickem-clubhouse-mode", "on"));
  let profileAnsweredAt = 0;
  await page.route("**/api/profile**", async (route) => { await new Promise((resolve) => setTimeout(resolve, 3000)); profileAnsweredAt = Date.now(); await route.fulfill({ json: { firstName: "Tyler", isCommissioner: true, showPoolChat: false } }); });
  await page.goto("/");
  await page.waitForURL(/\/clubhouse$/, { timeout: 30_000 });
  expect(profileAnsweredAt).toBe(0);   // left for the clubhouse before the account was read
});

test("with the switch up, the Standings link on another page goes straight to the clubhouse, never through the classic Standings", async ({ page }) => {
  await openClubhouse(page, { at: "/board" });
  await page.evaluate(() => window.localStorage.setItem("pickem-clubhouse-mode", "on"));
  await page.goto("/board");
  const standings = page.locator("nav a:visible", { hasText: "Standings" }).first();
  await expect(standings).toHaveAttribute("href", "/clubhouse", { timeout: 30_000 });
  // The classic Standings page never renders on the way.
  let classicShown = false;
  await page.exposeFunction("classicStandingsShown", () => { classicShown = true; });
  await page.evaluate(() => new MutationObserver(() => { if (document.querySelector("h1")?.textContent?.trim() === "Standings") (window as unknown as { classicStandingsShown: () => void }).classicStandingsShown(); }).observe(document.body, { childList: true, subtree: true }));
  await standings.click();
  await page.waitForURL(/\/clubhouse$/, { timeout: 30_000 });
  await page.waitForTimeout(500);
  expect(classicShown).toBe(false);
  // With the switch down it is the classic Standings again.
  await page.evaluate(() => window.localStorage.setItem("pickem-clubhouse-mode", "off"));
  await page.goto("/board");
  await expect(page.locator("nav a:visible", { hasText: "Standings" }).first()).toHaveAttribute("href", "/", { timeout: 30_000 });
});

test("a player sent back from the clubhouse has the switch put down, so the Standings do not send them straight back", async ({ page }) => {
  await openClubhouse(page, { at: "/board", commissioner: false, clubhouseAccess: false });
  await page.evaluate(() => window.localStorage.setItem("pickem-clubhouse-mode", "on"));
  await page.goto("/");
  // Off to the clubhouse, refused, the switch put down, and back to the Standings to stay.
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem("pickem-clubhouse-mode")), { timeout: 30_000 }).toBe("off");
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Standings", level: 1 })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/\/$/);   // and it stays
});

test("a player who is not the Commissioner is sent to the Standings and has no switch", async ({ page }) => {
  await openClubhouse(page, { commissioner: false });
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await expect(page.getByRole("link", { name: /Clubhouse view|Classic view/ })).toHaveCount(0);
});

test("a player the Commissioner has let into the clubhouse beta gets the room and the switch", async ({ page }) => {
  await openClubhouse(page, { commissioner: false, clubhouseAccess: true });
  await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/clubhouse$/);
  await expect(page.getByRole("link", { name: "Classic view" }).first()).toBeVisible();
});

test("a player the Commissioner has not let in is sent to the Standings, whatever the clubhouse beta says of others", async ({ page }) => {
  await openClubhouse(page, { commissioner: false, clubhouseAccess: false });
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await expect(page.getByRole("link", { name: /Clubhouse view|Classic view/ })).toHaveCount(0);
});

test("by night the Notifications sheet stays cream, so its green ticks (“You’re using the app”, “Notifications are on”) stay dark green, never mint on cream", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#notifications", theme: "night" });
  const phone = page.getByRole("dialog", { name: "Notifications" }).locator(".club-notify-phone");
  await expect(phone).toBeVisible({ timeout: 30_000 });
  const ink = await phone.evaluate((node) => { const tick = document.createElement("p"); tick.className = "text-green-800"; node.append(tick); const color = getComputedStyle(tick).color; tick.remove(); return color; });
  expect(ink).toBe("rgb(28, 98, 56)");
});

test("Notifications reads like a phone's settings: a switch for pool emails, the plan in three plain choices, every email folded under Choose each email, and Save", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#notifications", theme: "day" });
  const sheet = page.getByRole("dialog", { name: "Notifications" });
  const emails = sheet.getByRole("switch", { name: /Send me pool emails/ });
  await emails.check({ timeout: 30_000 });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  const plans = sheet.getByRole("group", { name: "Email plan" });
  await plans.getByRole("button", { name: "Regular" }).click();
  await expect(plans.getByRole("button", { name: "Regular" })).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.getByText("Essentials, plus the Slate")).toBeVisible();
  // One email switched off by hand: no plan is chosen any more, and the line says it is your own mix.
  await sheet.getByRole("button", { name: "Choose each email" }).click();
  await sheet.getByRole("switch", { name: /Fresh Slate on Wednesday/ }).uncheck();
  await expect(plans.getByRole("button", { name: "Regular" })).toHaveAttribute("aria-pressed", "false");
  await expect(sheet.getByText("Your own mix")).toBeVisible();
  await sheet.getByRole("group", { name: "Email plan" }).scrollIntoViewIfNeeded();
  await holdStill(page);
  await expect(page).toHaveScreenshot("clubhouse-notifications-plans-phone-390.png", { maxDiffPixels: 40 });
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("status")).toHaveText(/saved/i);
});

test("Notifications is a plate in the room's glass doors, like the others: it opens the player's notification settings in place, and the name menu leaves it out", async ({ page }) => {
  await openClubhouse(page);
  const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
  await expect(room).toBeVisible({ timeout: 30_000 });
  await page.getByRole("navigation", { name: "Account navigation" }).getByRole("button", { name: /Tyler/ }).click();
  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Notifications" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await room.getByRole("button", { name: "Notifications", exact: true }).click();
  await expect(page).toHaveURL(/\/clubhouse#notifications$/);
  await expect(page.getByRole("dialog", { name: "Notifications" }).getByText("Send me pool emails")).toBeVisible({ timeout: 30_000 });
});

test("the rules' list of articles scrolls to the article and stays on the rules", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#rules" });
  const rules = page.getByRole("dialog", { name: "Rulebook" });
  await expect(rules).toBeVisible({ timeout: 30_000 });
  // No sub-line under the title, and no second "Rulebook" heading above it: the page's own "The Rulebook" is the only title shown.
  await expect(rules).not.toContainText("Everything you need to know");
  expect((await rules.locator("h2").boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
  // The contents (owner, 2026-12-03; two columns 2026-12-13): the articles under their three parts, Pick'em's three down the left and
  // Survivor's and the Bowl Pool's beside them (a little wider, so "The Bowl Pool" keeps to one line); rows level within each column.
  const contents = rules.getByRole("navigation", { name: "Articles" });
  await expect(contents.locator("p")).toHaveText(["PICK’EM", "SURVIVOR", "THE BOWL POOL"]);
  const rows = await contents.getByRole("link").evaluateAll((links) => links.map((link) => { const box = link.getBoundingClientRect(); return [Math.round(box.x), Math.round(box.width)]; }));
  expect(rows.length).toBe(5);
  for (const row of rows) expect(row[1]).toBe(rows[row === rows[3] || row === rows[4] ? 3 : 0][1]);
  expect(await contents.getByRole("link").last().evaluate((link) => link.getBoundingClientRect().height)).toBeLessThan(50);   // one line
  expect(rows.slice(0, 3).every(([x]) => x === rows[0][0]) && rows.slice(3).every(([x]) => x === rows[3][0])).toBe(true);
  expect(rows[3][0]).toBeGreaterThan(rows[0][0] + rows[0][1]);
  await contents.getByRole("link").nth(3).click();
  await expect(rules).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Your ticket" })).toHaveCount(0);
  await expect(page).toHaveURL(/\/clubhouse#rules$/);
  // Every clause is lettered, (a) (b) (c), so it can be cited like a lawyer's: Article III(b).
  const letters = await rules.locator(".club-rules-article").first().locator("li").evaluateAll((items) => items.map((item) => getComputedStyle(item, "::before").content));
  expect(letters.length).toBeGreaterThan(1);
  for (const content of letters) expect(content).toContain("counter(clause, lower-alpha)");   // a, b, c in order; the browser keeps the counter in the computed value
});

test("opening the clubhouse loads one room picture (the one on screen), never the phone's on a desktop, and reads the Trophy Room only once the room has settled", async ({ page }) => {
  const asked: Array<{ at: number; path: string }> = [];
  const start = Date.now();
  page.on("request", (request) => { const path = new URL(request.url()).pathname; if (path.includes("/lab/clubhouse/room-") || path.startsWith("/api/trophy-room")) asked.push({ at: Date.now() - start, path }); });
  await openClubhouse(page, { size: SIZES["desktop-1280"], theme: "night" });
  await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
  const shown = Date.now() - start;
  const early = asked.filter((entry) => entry.at <= shown + 500).map((entry) => entry.path);
  expect(early.filter((path) => path.includes("/room-"))).toEqual(["/lab/clubhouse/room-night-wide.webp"]);
  expect(early.some((path) => path.startsWith("/api/trophy-room"))).toBe(false);
  await expect.poll(() => asked.some((entry) => entry.path.startsWith("/api/trophy-room")), { timeout: 10_000 }).toBe(true);
  expect(asked.some((entry) => entry.path.endsWith("-full.webp"))).toBe(false);
});

test("until the loading football's spin frames are ready it shows the ball itself, still, never a grey ghost of one", async ({ page }) => {
  await openClubhouse(page);
  await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
  // Open it again with the frames never arriving and the pool's read held, so the loading screen stays up.
  await page.route("**/football-spin.webp", (route) => route.abort());
  await page.route("**/api/home**", () => undefined);
  await page.goto("/clubhouse", { waitUntil: "commit" });
  const ball = page.locator(".football-loader-ball").first();
  await expect(ball).toBeVisible({ timeout: 30_000 });
  await expect(ball).not.toHaveClass(/is-ready/);
  expect(await ball.evaluate((node) => getComputedStyle(node).backgroundImage)).toContain("football-still.webp");
});

test("pulling down to refresh in the clubhouse reads the room again in place: no reload, no loading screen", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));   // pull to refresh runs in the installed app
  let homeReads = 0;
  page.on("request", (request) => { if (new URL(request.url()).pathname === "/api/home") homeReads += 1; });
  await openClubhouse(page);
  await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("html")).toHaveClass(/has-pull-refresh/);
  await page.evaluate(() => { (window as unknown as { stayed: boolean }).stayed = true; });
  const before = homeReads;
  await page.evaluate(() => {
    const target = document.body;
    const touch = (y: number) => new Touch({ identifier: 1, target, clientX: 195, clientY: y });
    const send = (type: string, y: number | null) => target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: y === null ? [] : [touch(y)], changedTouches: [touch(y ?? 0)] }));
    send("touchstart", 100);
    for (let step = 1; step <= 10; step += 1) send("touchmove", 100 + (160 * step) / 10);
    send("touchend", null);
  });
  await expect.poll(() => homeReads, { timeout: 10_000 }).toBeGreaterThan(before);
  await expect(page.locator(".pull-refresh-cover")).toHaveCount(0);   // no loading screen over the room
  await expect(page.locator(".pull-chain")).toHaveCount(0, { timeout: 10_000 });   // the chain goes once the room is read
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);   // the same page: no reload
});

test("a game still to play shows only its line on the ticker, with no small spread beside it", async ({ page }) => {
  await openClubhouse(page, { size: SIZES["desktop-1280"] });
  const cards = page.locator(".club-room-screen.is-spreads p");
  await expect(cards.first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".club-room-screen.is-spreads p > span.is-final")).toHaveCount(0);
  expect(await cards.first().locator(":scope > span").first().locator("em").innerText()).toMatch(/^([+-]\d+(\.\d)?|PK)$/);
});

test("tapping the room's ceiling light turns the lights down for night, and again back up for day", async ({ page }) => {
  await openClubhouse(page);
  const lamp = page.getByRole("button", { name: /Turn the lights down \(night\): the ceiling light/ });
  await lamp.click({ timeout: 30_000 });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  await page.getByRole("button", { name: /Turn the lights up \(day\): the ceiling light/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "day");
});

test("only the ceiling light changes day and night: the bar has no lamp that does, on a desktop or a phone", async ({ page }) => {
  for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await openClubhouse(page);
    await expect(page.getByRole("button", { name: /Turn the lights (down|up).*ceiling light/ })).toHaveCount(1, { timeout: 30_000 });
    await expect(page.getByRole("button", { name: /bar lamp/ })).toHaveCount(0);
  }
});

// The room on a phone and a desktop: every tap spot is thumb-sized however small its thing looks, and no two name plates overlap or leave the
// picture. (These held the Lab's sample room until the room went live; the real room is the same RoomScene.)
for (const [label, size] of Object.entries(SIZES)) {
  test(`the room's tap spots are thumb-sized and its name plates never overlap, at ${label}`, async ({ page }) => {
    await openClubhouse(page, { size });
    const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
    await expect(room).toBeVisible({ timeout: 30_000 });
    for (const spot of await room.locator(".club-room-spot").all()) {
      const box = (await spot.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    const plates = await room.locator(".club-room-tag").evaluateAll((tags) => tags.map((tag) => { const box = tag.getBoundingClientRect(); return { left: box.left, right: box.right, top: box.top, bottom: box.bottom }; }));
    expect(plates.length).toBeGreaterThanOrEqual(5);
    for (const [index, plate] of plates.entries()) {
      for (const other of plates.slice(index + 1)) expect(plate.right <= other.left || other.right <= plate.left || plate.bottom <= other.top || other.bottom <= plate.top, "plates do not overlap").toBe(true);
    }
  });
}

test("everything on the room's two screens sits inside them: every standings row whole, every game card whole, nothing spilling", async ({ page }) => {
  // A final on the lines board (two scores, the taller row) is the tightest fit.
  const finals = (response: BoardRead) => ({ ...response, games: response.games.map((game, index) => (index < 2 ? { ...game, status: "final", awayScore: 39, homeScore: 38 } : game)) });
  await openClubhouse(page, { scenarios: ["live-mixed-locks-survivor"], shapeBoard: finals });
  const board = page.locator(".club-room-screen.is-board");
  await expect(board.locator("li").first()).toBeVisible({ timeout: 30_000 });
  const spills = await page.evaluate(() => {
    const out: string[] = [];
    for (const screen of document.querySelectorAll<HTMLElement>(".club-room-screen.is-board, .club-room-screen.is-spreads")) {
      const box = screen.getBoundingClientRect();
      for (const row of screen.querySelectorAll<HTMLElement>("li, .club-room-leader")) { const r = row.getBoundingClientRect(); if (r.bottom > box.bottom + 0.5 || r.top < box.top - 0.5) out.push(`row ${row.textContent}`); }
      for (const card of screen.querySelectorAll<HTMLElement>(".club-ticker p")) if (card.scrollHeight > card.clientHeight + 1) out.push(`card ${card.textContent} ${card.scrollHeight}/${card.clientHeight}`);
    }
    return out;
  });
  expect(spills).toEqual([]);
  // The LEAD tag and every rank box sit centred in their rows, top and bottom alike.
  // Measured in the board's own layout (the screen is tilted into the picture, so page coordinates are skewed).
  const offCentre = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".club-room-screen.is-board :is(.club-room-leader, li)")].map((row) => {
    const tag = row.querySelector<HTMLElement>("i")!;
    const above = tag.offsetTop - row.offsetTop - row.clientTop, below = row.clientHeight - (above + tag.offsetHeight);
    return Math.abs(above - below);
  }));
  expect(Math.max(...offCentre), "tags centred in their rows").toBeLessThan(1.6);
  // Some room is left under the last row, so taller type on a phone cannot push it out.
  const slack = await page.evaluate(() => { const roll = document.querySelector<HTMLElement>(".club-roll")!, rows = [...document.querySelectorAll<HTMLElement>(".club-roll li")], last = rows[rows.length - 1]; return roll.clientHeight - (last.offsetTop - roll.offsetTop + last.offsetHeight); });
  expect(slack, "room to spare under the last row").toBeGreaterThan(2);
  // The board holds exactly the leader and five rows (owner, 2026-11-29: no black left under them), and the lines board exactly two
  // whole rows of games, each card inside its row.
  const fit = await page.evaluate(() => {
    // Measured as room for rows (a page may hold fewer when the pages are kept even), in the board's own layout.
    const board = document.querySelector<HTMLElement>(".club-room-screen.is-board")!, roll = board.querySelector<HTMLElement>(".club-roll")!, rows = [...roll.querySelectorAll<HTMLElement>("li")];
    const pitch = rows[1].offsetTop - rows[0].offsetTop, rowHeight = rows[0].offsetHeight, fits = Math.floor((roll.clientHeight - rowHeight) / pitch) + 1;
    const lastBottom = roll.offsetTop + rows[0].offsetTop - roll.offsetTop + (fits - 1) * pitch + rowHeight;
    const view = document.querySelector<HTMLElement>(".club-ticker-view")!, gameRows = [...view.querySelectorAll<HTMLElement>(".club-ticker > div")];
    const cardSpill = gameRows.flatMap((row) => [...row.querySelectorAll<HTMLElement>("p")].map((card) => card.offsetTop + card.offsetHeight - row.offsetTop - row.clientHeight)).filter((over) => over > 0.5);
    return { names: fits + 1, underLast: board.clientHeight - lastBottom, twoRows: Math.abs(2 * gameRows[0].offsetHeight - view.clientHeight), cardSpill };
  });
  expect(fit.names).toBe(6);
  expect(fit.underLast, "no empty band under the last row").toBeLessThan(10);
  expect(fit.twoRows, "two whole rows of games fill the lines board (to the rounded pixel)").toBeLessThanOrEqual(1);
  expect(fit.cardSpill).toEqual([]);
});

test("the room's games board stands two games wide and shifts up a row every 7 seconds", async ({ page }) => {
  await openClubhouse(page);
  const ticker = page.locator(".club-ticker");
  await expect(ticker.locator("p").first()).toBeVisible({ timeout: 30_000 });
  await expect(ticker.locator("> div").first().locator("p")).toHaveCount(2);   // two games a row
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const step = () => ticker.evaluate((node) => (node as HTMLElement).style.getPropertyValue("--step"));
  expect(await step()).toBe("0");
  await page.clock.runFor(5_500);
  expect(await step()).toBe("0");   // not yet: a row stays up most of the 7 seconds
  await page.clock.runFor(1_700);
  await expect.poll(step).toBe("1");
});

test("tapping the chalkboard's legend opens the list of every name to tick and the quick choices, and a name ticked off leaves the legend", async ({ page }) => {
  await openClubhouse(page, { homeExtra: { serverTime: "2026-12-10T18:00:00Z" } });
  await page.getByRole("button", { name: "Season Snapshot", exact: true }).click({ timeout: 30_000 });
  const sheet = page.getByRole("dialog", { name: "Season Snapshot" });
  const legend = sheet.getByRole("list", { name: "Players drawn" }).getByRole("listitem");
  await expect(legend).toHaveCount(8);
  // One running list: every name in one column, the leader first.
  const lefts = await legend.evaluateAll((rows) => rows.map((row) => Math.round(row.getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(1);
  await sheet.locator(".season-snapshot-legend").click();   // the legend itself is the way in, anywhere on it
  await expect(sheet.locator(".season-snapshot-key-row")).toHaveCount(8);
  await expect(sheet.getByRole("group", { name: "Players to show" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-snapshot-picker-phone-390.png", { maxDiffPixels: 40 });
  await sheet.locator(".season-snapshot-key-row").first().click();
  await expect(legend).toHaveCount(7);
  // Pressing anywhere off the list puts it away; the sheet stays open.
  await sheet.locator(".season-snapshot-chart").click({ position: { x: 40, y: 40 } });
  await expect(sheet.locator(".season-snapshot-key-row")).toHaveCount(0);
  await expect(sheet).toBeVisible();
});

test("the chalkboard sheet never slides sideways on a phone, in All or 6 Wk (owner, 2026-12-02)", async ({ page }) => {
  await openClubhouse(page, { homeExtra: { serverTime: "2026-12-10T18:00:00Z" } });
  await page.getByRole("button", { name: "Season Snapshot", exact: true }).click({ timeout: 30_000 });
  const sheet = page.getByRole("dialog", { name: "Season Snapshot" });
  await expect(sheet.locator(".club-chalk-tray")).toBeVisible();
  const body = sheet.locator(".cw-sheet-body");
  for (const range of ["All", "6 Wk"]) {
    await sheet.getByRole("button", { name: range, exact: true }).click();
    const [client, scroll] = await body.evaluate((node) => [node.clientWidth, node.scrollWidth]);
    expect(scroll, `${range}: nothing reaches past the sheet`).toBeLessThanOrEqual(client + 6);
    await body.evaluate((node) => { node.scrollLeft = 200; });
    expect(await body.evaluate((node) => node.scrollLeft), `${range}: a sideways swipe has nowhere to go`).toBeLessThanOrEqual(6);
  }
});

test("the way into the clubhouse is a light switch: up and glowing in the clubhouse, down on the classic site", async ({ page }) => {
  await openClubhouse(page);
  const sign = page.locator(".view-switch:visible");
  await expect(sign).toBeVisible({ timeout: 30_000 });
  await expect(sign).toHaveAttribute("data-on", "true");
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
  await expect(sign).toHaveScreenshot("site-nav-light-switch-up.png", { maxDiffPixels: 10 });
  await sign.click();
  await page.waitForURL((url) => !url.pathname.startsWith("/clubhouse"), { timeout: 30_000 });
  const dark = page.locator(".view-switch:visible");
  await expect(dark).toHaveAttribute("data-on", "false");
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.mouse.move(0, 400);
  await expect(dark).toHaveScreenshot("site-nav-light-switch-down.png", { maxDiffPixels: 10 });
});

test("the top bar holds still when day and night flip and when the switch goes between the clubhouse and the classic site", async ({ page }) => {
  for (const size of [SIZES["desktop-1280"], SIZES["phone-390"]]) {
    await openClubhouse(page, { size });
    await expect(page.locator(".view-switch:visible")).toBeVisible({ timeout: 30_000 });   // the account is read: the bar is whole
    await page.clock.runFor(1_500);
    // Where each thing in the bar is centred (a turning icon keeps its centre), and how tall the tabs are.
    const bar = () => page.evaluate(() => [...document.querySelectorAll(".site-nav-brand, .site-nav-links, .theme-toggle, .theme-toggle-icon, .view-switch, .account-menu")]
      .filter((node) => node.getBoundingClientRect().width > 0)
      .map((node) => { const box = node.getBoundingClientRect(); return `${node.className.toString().split(" ")[0]} ${Math.round(box.x + box.width / 2)},${Math.round(box.y + box.height / 2)}${node.classList.contains("site-nav-links") ? ` h${Math.round(box.height)}` : ""}`; }));
    const start = await bar();
    await page.locator(".theme-toggle:visible").click();
    await page.mouse.move(0, 400);
    await page.clock.runFor(1_000);
    expect(await bar(), `day to night at ${size.width}px`).toEqual(start);
    await page.locator(".view-switch:visible").click();
    await page.waitForURL((url) => !url.pathname.startsWith("/clubhouse"), { timeout: 30_000 });
    await page.mouse.move(0, 400);
    await page.clock.runFor(1_500);
    expect(await bar(), `clubhouse to classic at ${size.width}px`).toEqual(start);
  }
});

test("a refresh pulled down in the clubhouse blinks the lit lamps (never with reduce motion)", async ({ page }) => {
  await openClubhouse(page);
  await expect(page.locator(".club-lamp.is-in").first()).toBeVisible({ timeout: 30_000 });
  const blinking = () => page.evaluate(() => [...document.querySelectorAll(".clubhouse-page .club-lamp:not(.is-off)")].some((lamp) => getComputedStyle(lamp).animationName.startsWith("lamp-blink")));
  const pull = () => page.evaluate(() => window.dispatchEvent(new CustomEvent("pickem-pull-refresh", { cancelable: true, detail: { done: null } })));
  expect(await blinking(), "quiet until a refresh").toBe(false);
  await pull();   // with "reduce motion" on, a refresh is still read but nothing blinks
  await page.waitForTimeout(1_500);
  expect(await blinking(), "reduce motion").toBe(false);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await pull();
  await expect.poll(blinking, { intervals: [50], timeout: 15_000 }).toBe(true);
});

for (const [label, size] of [["phone-390", SIZES["phone-390"]], ["desktop-1280", SIZES["desktop-1280"]]] as const) {
  test(`the Trophy Room's plaque shelf has just its title, no extra line, at ${label}`, async ({ page }) => {
    await openClubhouse(page, { size });
    await page.getByRole("navigation", { name: "Clubhouse rooms" }).getByRole("button", { name: "Trophy Room", exact: true }).click();
    const wall = page.getByRole("dialog", { name: "Trophy Room" }).locator(".club-case.club-wall");
    await expect(wall.getByRole("region", { name: "Plaques" })).toBeVisible({ timeout: 30_000 });
    await expect(wall.getByRole("heading", { name: "Plaques" })).toHaveCount(0);
    await expect(page.getByText("one for every season")).toHaveCount(0);
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
    await wall.scrollIntoViewIfNeeded();
    // The pop-up has settled: the shelf's place reads the same twice running (a part-way place gave a picture a pixel taller or shorter).
    let last = "";
    await expect.poll(async () => { const box = JSON.stringify(await wall.boundingBox()); const still = box === last; last = box; return still; }, { intervals: [150] }).toBe(true);
    await expect(wall).toHaveScreenshot(`clubhouse-plaques-${label}.png`, { maxDiffPixels: 40 });
  });
}

test("a final with many players on one side lists their names side by side, as many to a line as fit (not one per line)", async ({ page }) => {
  const crowded = (response: BoardRead) => ({ ...response, games: response.games.map((game, index) => (index === 0 ? { ...game, awayPickers: ["Ron", "Connor", "Rick", "Dana", "Al"], homePickers: [] } : game)) });
  await openClubhouse(page, { scenarios: ["live-mixed-locks-survivor"], at: "/clubhouse#slate", shapeBoard: crowded });
  const form = page.getByRole("dialog", { name: "Your ticket" });
  const names = form.locator("ol > li").first().locator(".club-board-final em").first();
  await expect(names.locator("u")).toHaveCount(5, { timeout: 30_000 });
  const rows = await names.locator("u").evaluateAll((nodes) => new Set(nodes.map((node) => Math.round(node.getBoundingClientRect().top))).size);
  expect(rows, "five names share fewer than five lines").toBeLessThan(5);
  await page.evaluate(() => document.fonts.ready);
  await expect(form.locator("ol > li").first()).toHaveScreenshot("clubhouse-ticket-many-pickers-phone-390.png", { maxDiffPixels: 40 });
});

test("side by side teams on the games board keep their names level when one side's pickers run to a second line", async ({ page }) => {
  await openClubhouse(page);
  await page.getByRole("navigation", { name: "Clubhouse rooms" }).getByRole("button", { name: "Make your picks", exact: true }).click();
  const row = page.getByRole("dialog", { name: "Your ticket" }).locator("li:has(.club-board-at)").first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  // Give the left side a tall list of pickers (the right side has none): its box grows, the other's stretches to match.
  await row.locator(".club-board-cell").first().evaluate((cell) => {
    const note = document.createElement("span");
    note.className = "club-board-final";
    note.innerHTML = `<b>30</b><em>${"SOME LONG NAME · ".repeat(8)}</em>`;
    cell.appendChild(note);
  });
  const tops = await row.locator(".club-board-team").evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)));
  expect(tops[0]).toBe(tops[1]);
  const heights = await row.locator(".club-board-cell").evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().height)));
  expect(heights[0]).toBe(heights[1]);
});

test("the sun and the moon sit in the exact middle of the day and night button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openClubhouse(page);
  const toggle = page.locator("button.theme-toggle:visible").first();
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  for (let turn = 0; turn < 2; turn++) {
    await page.waitForTimeout(600);   // let the turn settle
    const box = (await toggle.boundingBox())!;
    const glyph = (await toggle.locator("svg").boundingBox())!;
    expect(Math.abs(glyph.x + glyph.width / 2 - box.x - box.width / 2)).toBeLessThan(1);
    expect(Math.abs(glyph.y + glyph.height / 2 - box.y - box.height / 2)).toBeLessThan(1);
    await toggle.click();
  }
});

test.describe("the chalkboard on a touch phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("a tap near a line (not on it) picks that line, and a second tap there lets it go, in All and 6 Wk (owner, 2026-12-02)", async ({ page }) => {
    await openClubhouse(page, { homeExtra: { serverTime: "2026-12-10T18:00:00Z" } });
    await page.getByRole("button", { name: "Season Snapshot", exact: true }).click({ timeout: 30_000 });
    const sheet = page.getByRole("dialog", { name: "Season Snapshot" });
    for (const range of ["All", "6 Wk"]) {
      await sheet.getByRole("button", { name: range, exact: true }).click();
      const ribbons = sheet.locator(".season-snapshot-lines .season-snapshot-ribbon");
      await expect(ribbons.first()).toBeVisible();
      await page.waitForTimeout(600);   // the axis settles
      // The segment highest on the chart, a few pixels below its middle: near it, not on its 3px line.
      const spot = await ribbons.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect())
        .filter((box) => box.width > 8 && box.left >= 0 && box.right <= window.innerWidth)
        .sort((a, b) => a.top - b.top)[0]).then((box) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 + 7 }));
      await page.touchscreen.tap(spot.x, spot.y);
      await expect(sheet.locator(".season-snapshot-lines .season-snapshot-ribbon:not(.is-dim)").first(), `${range}: one line is picked`).toBeVisible();
      await expect(sheet.locator(".season-snapshot-lines .season-snapshot-ribbon.is-dim").first(), `${range}: the rest step back`).toBeVisible();
      await page.touchscreen.tap(spot.x, spot.y);
      await expect(sheet.locator(".season-snapshot-lines .season-snapshot-ribbon.is-dim"), `${range}: tapped again, it lets go`).toHaveCount(0);
    }
  });
});

for (const label of ["phone-390", "desktop-1280"] as const) {
  test(`a new chat message puts the envelope on the Chat sign, and opening the chat takes it off, at ${label}`, async ({ page }) => {
    await openClubhouse(page, { size: SIZES[label], homeExtra: { newChat: true } });
    const reads: string[] = [];
    await page.route("**/api/pool-chat**", (route) => { reads.push(route.request().url()); return route.fulfill({ json: { messages: [{ id: "m1", body: "Who has the Bills?", createdAt: "2026-11-29T18:00:00Z", isDeleted: false, isModerator: false, playerName: "Connor", canDelete: false }] } }); });
    const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
    await expect(room).toBeVisible({ timeout: 30_000 });
    const envelope = room.getByRole("img", { name: "New message" });
    await expect(envelope).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
    // The sign with its envelope, which hangs off the sign's left edge, and a little of the room around both.
    const box = (await room.locator(".club-room-tag.has-mail").boundingBox())!;
    const clip = { x: Math.max(0, box.x - 48), y: Math.max(0, box.y - 12), width: box.width + 60, height: box.height + 24 };
    await expect(page).toHaveScreenshot(`clubhouse-chat-envelope-${label}.png`, { clip, maxDiffPixels: 20 });
    // Only an open chat's read marks it read: the background reads never say seen.
    expect(reads.some((url) => url.includes("seen=1"))).toBe(false);
    await room.getByRole("button", { name: "Pool chat", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Pool chat" })).toBeVisible();
    await expect.poll(() => reads.some((url) => url.includes("seen=1"))).toBe(true);
    await expect(envelope).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Pool chat" })).toBeHidden();
    await expect(envelope).toHaveCount(0);
  });
}

// Owner, 2026-12-09: "an option similar to the pool action button that pops up ... to set everyone to zero to start that 6 week stretch".
test("the chalkboard's 6 Wk view offers Start at 0, which starts every line at zero at the stretch's first week", async ({ page }) => {
  await page.setViewportSize(SIZES["phone-390"]);
  await openClubhouse(page, { homeExtra: { serverTime: "2026-12-10T18:00:00Z" } });
  await page.getByRole("button", { name: "Season Snapshot", exact: true }).click({ timeout: 30_000 });
  const sheet = page.getByRole("dialog", { name: "Season Snapshot" });
  await expect(sheet.locator(".club-chalk-tray")).toBeVisible();
  await sheet.getByRole("button", { name: "All", exact: true }).click();
  await expect(sheet.getByRole("button", { name: "Start at 0" }), "only in the 6 Wk view").toHaveCount(0);
  const switchBox = () => sheet.getByRole("group", { name: "Weeks shown" }).boundingBox();
  const before = (await switchBox())!;
  await sheet.getByRole("button", { name: "6 Wk", exact: true }).click();
  const zero = sheet.getByRole("button", { name: "Start at 0" });
  await expect(zero).toBeVisible();
  // It appears to the left of All / 6 Wk, and the switch does not move (owner, 2026-12-09).
  const after = (await switchBox())!;
  expect(Math.abs(after.x - before.x), "the switch stays put").toBeLessThanOrEqual(0.5);
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(0.5);
  expect((await zero.boundingBox())!.x, "Start at 0 is on its left").toBeLessThan(after.x);
  await expect(zero).toHaveAttribute("aria-pressed", "false");
  const legend = () => sheet.locator(".season-snapshot-legend li strong").allTextContents();
  const season = (await legend()).map(Number);
  await zero.click();
  await expect(zero).toHaveAttribute("aria-pressed", "true");
  // The axis now starts at zero.
  await expect(sheet.locator(".season-snapshot-tick:not(.is-leaving)").filter({ hasText: /^0$/ })).toHaveCount(1);
  // The names say what the lines say (owner, 2026-12-11): each player's wins in the six weeks, no more than the season's, and back to
  // the season's totals once it is off.
  await expect.poll(async () => (await legend()).map(Number).some((wins, index) => wins < season[index])).toBe(true);
  const stretch = (await legend()).map(Number);
  expect(stretch.every((wins) => wins >= 0 && wins <= 6 * 2), "at most two wins a week over six weeks").toBe(true);
  // Held half-way to the next six weeks, the names still count the six weeks the lines start from, never seven (owner, 2026-12-13:
  // "12 wins over 6 weeks. That never happened").
  const named = () => sheet.locator(".season-snapshot-legend li").evaluateAll((rows) => rows.map((row) => (row.textContent ?? "").replace(/\s+/g, " ").trim()).sort());
  const plot = sheet.locator(".season-snapshot-plot-scroll").first();
  const wasLeft = await plot.evaluate((node) => node.scrollLeft);
  await plot.evaluate((node) => { node.scrollLeft = 0; });
  await expect.poll(async () => plot.evaluate((node) => node.scrollLeft)).toBe(0);
  await page.waitForTimeout(200);
  const firstSix = await named();
  const weekWidth = await plot.evaluate((node) => (node.scrollWidth - node.clientWidth) / 3);   // nine weeks: three stops past the first six
  await plot.evaluate((node, left) => { node.scrollLeft = left; }, weekWidth / 2);
  await page.waitForTimeout(250);
  expect(await named(), "half-way: still the first six weeks").toEqual(firstSix);
  await plot.evaluate((node, left) => { node.scrollLeft = left; }, wasLeft);   // back where it was for the picture
  await expect.poll(async () => (await legend()).map(Number)).toEqual(stretch);
  await holdStill(page, sheet.locator(".season-snapshot"));
  await expect(sheet.locator(".season-snapshot")).toHaveScreenshot("clubhouse-snapshot-six-from-zero-phone-390.png", { maxDiffPixels: 60 });
  await zero.click();
  await expect.poll(async () => (await legend()).map(Number).sort((x, y) => y - x)).toEqual([...season].sort((x, y) => y - x));
});
// On a desktop the Trophy Room's shelf sat left of the sheet's handle (owner, 2026-12-09): the scrollbar's room on the right had no
// match on the left. The shelf is centred under the handle at every desktop width.
for (const width of [1280, 1920]) {
  test(`the Trophy Room is centred under its handle on a desktop ${width} wide`, async ({ page }) => {
    await openClubhouse(page, { size: SIZES["desktop-1280"] });
    await page.setViewportSize({ width, height: 1000 });
    await page.getByRole("navigation", { name: "Clubhouse rooms" }).getByRole("button", { name: "Trophy Room", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Trophy Room" });
    const shelf = sheet.locator(".club-case").first();
    await expect(shelf).toBeVisible({ timeout: 30_000 });
    const middle = async (box: Promise<{ x: number; width: number } | null>) => { const b = (await box)!; return b.x + b.width / 2; };
    await expect.poll(async () => Math.abs(await middle(shelf.boundingBox()) - await middle(sheet.locator(".cw-handle").boundingBox())), { message: "shelf and handle share a centre" }).toBeLessThanOrEqual(1);
  });
}

// Small text pass (owner, 2026-12-11): the Trophy Room's table headings read at 11px or more at every width (they were 9.6px on a desktop).
for (const label of ["phone-390", "desktop-1280"] as const) {
  test(`the Trophy Room's table headings are at least 11px, ${label}`, async ({ page }) => {
    await openClubhouse(page, { size: SIZES[label] });
    await page.getByRole("navigation", { name: "Clubhouse rooms" }).getByRole("button", { name: "Trophy Room", exact: true }).click({ timeout: 30_000 });
    const heads = page.getByRole("dialog", { name: "Trophy Room" }).locator(".trophy-table thead th");
    await expect(heads.first()).toBeVisible({ timeout: 30_000 });
    const sizes = await heads.evaluateAll((nodes) => nodes.map((node) => parseFloat(getComputedStyle(node).fontSize)));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11);
  });
}

// Never stuck on the loading football (owner, 2026-12-12: after signing in on an iPhone the football spun forever). A read that stalls is
// given up after 15 seconds and asked again; a server that keeps failing gets a plain message and a Try again button, never a bounce.
test("a stalled sign-in check and a stalled room read are given up and asked again: the room still opens", async ({ page }) => {
  test.setTimeout(120_000);
  await openClubhouse(page);
  await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
  const stalled = new Set<string>();
  // The first account read and the first room read after the reload never answer, as on a phone that dropped them.
  for (const path of ["**/api/profile**", "**/api/home**"]) {
    await page.route(path, async (route) => { if (stalled.has(path)) return route.fallback(); stalled.add(path); await new Promise(() => {}); });
  }
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 90_000 });
  expect([...stalled].sort()).toEqual(["**/api/home**", "**/api/profile**"]);
  await expect(page).toHaveURL(/\/clubhouse$/);
});

test("when the account cannot be read at all the clubhouse says so with Try again, and stays the clubhouse", async ({ page }) => {
  test.setTimeout(90_000);
  await openClubhouse(page);
  await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
  let down = true;
  await page.route("**/api/profile**", (route) => (down ? route.fulfill({ status: 500, json: { error: "down" } }) : route.fallback()));
  await page.reload();
  const tryAgain = page.getByRole("button", { name: "Try again" });
  await expect(tryAgain).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("The clubhouse could not be loaded.")).toBeVisible();
  await expect(page).toHaveURL(/\/clubhouse$/);   // a failed read is not a no: nobody is sent away
  down = false;
  await tryAgain.click();
  await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
});

// Springs (owner, 2026-12-12): pop-ups rise on a spring, knobs bounce, the pop-up tabs change at once.
test("the clubhouse moves on springs: pop-ups settle, the pop-up tabs change at once; with reduced motion, no springs", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#standings" });
  await expect(page.getByRole("dialog").first()).toBeVisible({ timeout: 30_000 });
  const read = () => page.evaluate(() => ({
    springs: CSS.supports("transition-timing-function", "linear(0, 1)"),
    sheet: getComputedStyle(document.querySelector(".clubhouse-page .cw-sheet[open]")!).animationTimingFunction,
    tab: getComputedStyle(document.querySelector(".clubhouse-page .club-deck-tabs button")!).transitionDuration,
    launch: getComputedStyle(document.querySelector(".clubhouse-page")!).getPropertyValue("--spring-launch").trim(),
    snap: getComputedStyle(document.querySelector(".clubhouse-page")!).getPropertyValue("--spring-snap").trim(),
    open: getComputedStyle(document.querySelector(".clubhouse-page")!).getPropertyValue("--spring-open").trim(),
  }));
  const still = await read();   // the helper asks for reduced motion
  expect(still.sheet).not.toMatch(/^linear/);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const motion = await read();
  test.skip(!motion.springs, "this browser has no linear() easing");
  const stops = (curve: string) => curve.slice(7, -1).split(",").map(Number);   // the dev server writes 0.109 as .109
  expect(Math.max(...stops(motion.sheet.replace(/ [\d.]+%/g, "")))).toBeGreaterThan(1.02);   // opening, it carries past where it rests and springs back
  expect(motion.tab).toBe("0s");
  // The style sheet's springs are the very curves src/lib/springs.ts draws for the pieces script moves.
  expect(stops(motion.launch)).toEqual(stops(drawSpring(LAUNCH).easing));
  expect(stops(motion.snap)).toEqual(stops(drawSpring(SNAP).easing));
  expect(stops(motion.open)).toEqual(stops(drawBounce(OPEN_BOUNCE.past, OPEN_BOUNCE.up).easing));
});

// Smooth corners (owner, 2026-12-12): the clubhouse's curves ease into the bend, Apple style, wherever the browser can draw it.
test("the clubhouse's rounded corners are smooth: they ease into the bend instead of turning all at once", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#standings" });
  const sheet = page.getByRole("dialog").first();
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  const shapes = await page.evaluate(() => CSS.supports("corner-shape", "superellipse(1.4)")
    ? [...document.querySelectorAll(".clubhouse-page [role=dialog], .clubhouse-page .club-deck-tabs button")].map((n) => getComputedStyle(n).getPropertyValue("corner-shape"))
    : null);
  test.skip(shapes === null, "this browser has no corner-shape");
  expect(shapes!.length).toBeGreaterThan(3);
  for (const shape of shapes!) expect(shape).toContain("superellipse(1.4)");
  // Circles stay true circles (lamps, logo discs, dots, knobs): anything as wide as tall and fully rounded keeps the plain round corner.
  for (const pane of ["standings", "slate", "survivor", "trophies", "notifications"]) {
    await page.evaluate((p) => { window.location.hash = p; }, pane);
    await page.waitForTimeout(800);
    const squared = await page.evaluate(() => [...document.querySelectorAll(".clubhouse-page *")].flatMap((node) => [null, "::before", "::after"].map((pe) => {
      const s = getComputedStyle(node, pe); if (pe && s.content === "none") return "";
      if (!s.getPropertyValue("corner-shape").includes("superellipse(1.4)")) return "";
      const box = node.getBoundingClientRect(); const w = pe ? parseFloat(s.width) : box.width, h = pe ? parseFloat(s.height) : box.height;
      const r = /%/.test(s.borderTopLeftRadius) ? parseFloat(s.borderTopLeftRadius) / 100 * Math.min(w, h) : parseFloat(s.borderTopLeftRadius);
      return w > 3 && Math.abs(w - h) < 2 && r >= w / 2 - 1 ? `${node.tagName}.${node.className}${pe ?? ""}` : "";
    })).filter(Boolean));
    expect(squared, `circles squared off on ${pane}`).toEqual([]);
  }
});

// Momentum (owner, 2026-12-12): a pop-up keeps the finger's speed. A quick flick down puts it away even from a short pull; a slow pull
// that short springs back, on a spring that starts at the finger's speed; a pull down thrown back up stays.
test("a pop-up carries the finger's speed: a quick short flick puts it away, a slow short pull springs back, a throw back up keeps it", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#standings" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const sheet = page.locator(".clubhouse-page .cw-sheet[open]");
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  // Drags the sheet's handle through `path` (px below the start), a step every `gap` ms, then lets go.
  const pull = (path: number[], gap: number) => page.evaluate(async ({ path, gap }) => {
    const target = document.querySelector(".cw-sheet[open] .cw-handle")!;
    const box = target.getBoundingClientRect();
    const touch = (y: number) => new Touch({ identifier: 1, target, clientX: box.x + box.width / 2, clientY: box.y + 4 + y });
    const send = (type: string, y: number | null) => target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: y === null ? [] : [touch(y)], changedTouches: [touch(y ?? path[path.length - 1])] }));
    send("touchstart", 0);
    for (const y of path) { await new Promise((done) => setTimeout(done, gap)); send("touchmove", y); }
    send("touchend", null);
    return getComputedStyle(document.querySelector(".cw-sheet[open] .cw-sheet-body")!).transitionTimingFunction;
  }, { path, gap });

  // Slow and short: back it goes, on a spring.
  const easing = await pull([10, 20, 30, 40, 50, 60], 60);
  expect(easing).toMatch(/^linear\(/);
  await page.waitForTimeout(700);
  await expect(sheet).toBeVisible();
  // Down a long way, then thrown back up: it stays.
  await pull([40, 80, 120, 160, 200, 180, 140, 110], 16);
  await page.waitForTimeout(700);
  await expect(sheet).toBeVisible();
  // Quick and short (60px in about 50ms): put away.
  await pull([15, 30, 45, 60], 12);
  await expect(page.locator(".clubhouse-page .cw-sheet[open]")).toHaveCount(0, { timeout: 3_000 });
});

// Every size (owner, 2026-12-12): only a phone's ticket runs edge to edge. On anything wider it floats, centred, at its natural width, so
// its picks never spread apart; it lays out by its own width (a six-game round keeps to logos and lines until it has 900px); and the bar
// across the top stays on one line.
for (const [name, scenario] of [["regular", "upcoming-unpicked"], ["playoff", "playoff-upcoming"]] as const) {
  test(`in the middle size (820) the ticket floats centred at its natural width and the bar stays on one line: ${name}`, async ({ page }) => {
    const size = SIZES["tablet-820"];
    await openClubhouse(page, { size, scenarios: [scenario] });
    const dock = page.locator(".club-ticket-dock");
    await expect(dock).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
    await imagesLoaded(page);
    const box = (await dock.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - size.width / 2)).toBeLessThanOrEqual(1);   // centred
    expect(box.x).toBeGreaterThanOrEqual(15);   // floating, not edge to edge
    if (name === "regular") expect(box.width).toBeLessThanOrEqual(545);   // a regular week: the desktop's 34rem
    // No pick's words cut short, and no lamp over the words beside it.
    const clipped = await dock.locator(".slip-place").evaluateAll((places) => places.flatMap((place) => {
      const words = place.querySelector(".slip-words"), lamp = place.querySelector(".club-lamp");
      const cut = [...place.querySelectorAll(".slip-pick, small")].filter((node) => getComputedStyle(node).position !== "absolute" && node.scrollWidth > node.clientWidth + 1).map((node) => `cut: ${node.textContent}`);
      const over = words && lamp && getComputedStyle(words).position !== "absolute" && lamp.getBoundingClientRect().right > words.getBoundingClientRect().left + 0.5 && getComputedStyle(place).gridTemplateColumns.split(" ").length > 1 ? [`lamp over: ${words.textContent}`] : [];
      return [...cut, ...over];
    }));
    expect(clipped).toEqual([]);
    const links = page.locator(".site-nav-links a");
    const tops = await links.evaluateAll((all) => all.map((link) => Math.round(link.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);   // one line
    await expect(dock).toHaveScreenshot(`clubhouse-ticket-${name}-tablet-820.png`, { maxDiffPixels: 30 });
    await page.locator(".club-ticket-tab").click();
    await expect(dock).toHaveClass(/is-tucked/);
    await holdStill(page, dock);
    await expect(dock).toHaveScreenshot(`clubhouse-ticket-${name}-tucked-tablet-820.png`, { maxDiffPixels: 30 });
  });
}

// Owner, 2026-12-12: like an iPhone sheet, a pop-up pushed up past where it rests gives, less and less the further the finger goes, and
// settles back down when let go.
test("a pop-up pushed up past its rest gives, less the further it goes, and settles back when let go", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#standings" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".clubhouse-page .cw-sheet[open]")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(700);
  const lifts = await page.evaluate(async () => {
    const target = document.querySelector(".cw-sheet[open] .cw-handle")!;
    const body = document.querySelector<HTMLElement>(".cw-sheet[open] .cw-sheet-body")!;
    const box = target.getBoundingClientRect();
    const touch = (y: number) => new Touch({ identifier: 1, target, clientX: box.x + box.width / 2, clientY: box.y + 4 + y });
    const send = (type: string, y: number | null) => target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: y === null ? [] : [touch(y)], changedTouches: [touch(y ?? -200)] }));
    const where = () => new DOMMatrixReadOnly(getComputedStyle(body).transform).m42;
    send("touchstart", 0);
    const seen: number[] = [];
    for (const y of [-10, -50, -100, -200]) { await new Promise((done) => setTimeout(done, 30)); send("touchmove", y); seen.push(where()); }
    send("touchend", null);
    return seen;
  });
  // Up it goes, less than the finger, and less again the further it goes.
  expect(lifts[2]).toBeLessThan(-30);
  expect(lifts[2]).toBeGreaterThan(-50);
  expect(lifts[3] - lifts[2]).toBeGreaterThan(-30);   // the next 100px of finger lift it less than 30px more
  await expect.poll(() => page.locator(".cw-sheet[open] .cw-sheet-body").evaluate((body) => new DOMMatrixReadOnly(getComputedStyle(body).transform).m42), { timeout: 2_000 }).toBe(0);
  await expect(page.locator(".clubhouse-page .cw-sheet[open]")).toBeVisible();
});

test("pushing up on a long list that has more below scrolls the list: the pop-up does not stretch", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#rules" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".clubhouse-page .cw-sheet[open]")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(700);
  const moved = await page.evaluate(async () => {
    const body = document.querySelector<HTMLElement>(".cw-sheet[open] .cw-sheet-body")!;
    const scroller = [...body.querySelectorAll<HTMLElement>("*")].find((node) => node.scrollHeight > node.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(node).overflowY));
    if (!scroller) return "no long list";
    const target = scroller.firstElementChild ?? scroller;
    const box = scroller.getBoundingClientRect();
    const touch = (y: number) => new Touch({ identifier: 1, target, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 + y });
    const send = (type: string, y: number | null) => target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: y === null ? [] : [touch(y)], changedTouches: [touch(y ?? -120)] }));
    send("touchstart", 0);
    for (const y of [-20, -60, -120]) { await new Promise((done) => setTimeout(done, 20)); send("touchmove", y); }
    const at = new DOMMatrixReadOnly(getComputedStyle(body).transform).m42;
    send("touchend", null);
    return at;
  });
  expect(moved).toBe(0);
});


test("the whole season on a phone numbers every other week, back from the latest, so no two week numbers touch (owner, 2026-12-13)", async ({ page }) => {
  await page.setViewportSize(SIZES["phone-390"]);
  await openClubhouse(page, { homeExtra: { serverTime: "2026-12-10T18:00:00Z" } });
  await page.route("**/api/season-snapshot**", (route) => route.fulfill({ json: seasonSnapshotResponse("", 14) }));
  await page.reload();
  await page.getByRole("button", { name: "Season Snapshot", exact: true }).click({ timeout: 30_000 });
  const sheet = page.getByRole("dialog", { name: "Season Snapshot" });
  await sheet.getByRole("button", { name: "All", exact: true }).click({ timeout: 30_000 });
  const numbers = sheet.locator(".season-snapshot-chart svg[role='img'] text").filter({ hasText: /^\d+$/ });
  await expect(numbers).toHaveText(["2", "4", "6", "8", "10", "12", "14"]);
  const boxes = await numbers.evaluateAll((nodes) => nodes.map((node) => { const box = node.getBoundingClientRect(); return [box.left, box.right]; }));
  for (let index = 1; index < boxes.length; index++) expect(boxes[index][0] - boxes[index - 1][1], `room between ${index * 2} and ${index * 2 + 2}`).toBeGreaterThan(6);
});

test("the last week's number sits centred under its line, like every other week's (owner, 2026-12-14)", async ({ page }) => {
  await page.setViewportSize(SIZES["phone-390"]);
  await openClubhouse(page, { homeExtra: { serverTime: "2026-12-10T18:00:00Z" } });
  await page.route("**/api/season-snapshot**", (route) => route.fulfill({ json: seasonSnapshotResponse("", 14) }));
  await page.reload();
  await page.getByRole("button", { name: "Season Snapshot", exact: true }).click({ timeout: 30_000 });
  const sheet = page.getByRole("dialog", { name: "Season Snapshot" });
  await sheet.getByRole("button", { name: "All", exact: true }).click({ timeout: 30_000 });
  const plot = sheet.locator(".season-snapshot-chart svg[role='img']");
  await expect(plot.locator("text").filter({ hasText: /^14$/ })).toHaveCount(1);
  const offsets = await plot.evaluate((svg) => {
    const lines = [...svg.querySelectorAll("line[stroke-dasharray]")].map((line) => line.getBoundingClientRect().left);
    return [...svg.querySelectorAll("text")].filter((text) => /^\d+$/.test(text.textContent ?? "")).map((text) => {
      const box = text.getBoundingClientRect(), middle = box.left + box.width / 2;
      return Math.min(...lines.map((left) => Math.abs(left - middle)));
    });
  });
  expect(Math.max(...offsets), JSON.stringify(offsets)).toBeLessThan(1.5);
});
