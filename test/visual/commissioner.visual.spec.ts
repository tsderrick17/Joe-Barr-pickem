import { expect, test, type Page } from "@playwright/test";
import { holdStill, imagesLoaded } from "./images-loaded";
import { settleNetwork, signIn } from "./session";
import { shots } from "./coverage";
import { BOWL_OPENING_PREVIEW, commissionerApi, NOW, PLAYERS, REMINDERS, TROPHY_ROOM } from "./commissioner-fixtures.mjs";

// The desk is one person's tool, used on a phone and a desktop: those two widths, day and night. (It was also shot at 360 and 700 wide by day, which
// added about 22 images of 1 MB each and caught nothing the 390 and 1280 shots did not.)

/** Every call the desk makes is answered from fixtures; anything else is an empty 204, and no write ever reaches a server. */
async function serve(page: Page, state: string) {
  const api = commissionerApi(state) as Record<string, unknown>;
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/api\//, "");
    if (route.request().method() !== "GET") return route.fulfill({ status: 204, body: "" });
    if (path === "profile") return route.fulfill({ json: { firstName: "Tyler", isCommissioner: true, showPoolChat: false } });
    if (path === "admin/players") return route.fulfill({ json: PLAYERS });
    if (path === "admin/reminders") return route.fulfill({ json: REMINDERS });
    if (path === "trophy-room") return route.fulfill({ json: TROPHY_ROOM });
    if (path === "pool-chat") return route.fulfill({ json: { messages: [] } });
    if (path in api) return route.fulfill({ json: api[path] });
    return route.fulfill({ status: 204, body: "" });
  });
  await page.route("https://placeholder.invalid/**", (route) => route.abort());
  await page.clock.install({ time: new Date(NOW) });
  // Motion off, as a person who turns it off would see it: the dial sits on its page at once instead of swinging, so every shot is the same.
  await page.emulateMedia({ reducedMotion: "reduce" });
  // The dial's "drag to turn" hint shows on the first three visits and fades after four seconds; screenshots are taken as on a later visit.
  await page.addInitScript(() => window.localStorage.setItem("commissioner-dial-hint", "3"));
}

async function settle(page: Page, ready: string, path = "/admin") {
  await page.goto(path);
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".cw-shell[data-status=ready]")).toBeAttached({ timeout: 30_000 });   // the live status is in, so titles and rings are final
  await page.evaluate(() => document.fonts.ready);
  await page.reload();
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((image) => { (image as HTMLImageElement).loading = "eager"; }));
  await imagesLoaded(page);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode().catch(() => undefined))));
  await settleNetwork(page);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

// The wheel and every page it opens, in each state that changes them; the rest use the healthy day. The dial along the bottom is in every page shot.
const PAGES: Array<{ id: string; path: string; ready: string; states: string[] }> = [
  { id: "wheel", path: "/admin", ready: ".cw-hub", states: ["healthy", "attention", "quiet"] },
  { id: "gameday", path: "/admin/gameday", ready: ".commissioner-flow", states: ["healthy", "attention", "quiet"] },
  { id: "health", path: "/admin/health", ready: ".cw-page-head", states: ["healthy", "attention"] },
  { id: "stats", path: "/admin/stats", ready: ".pool-stats-tiles", states: ["healthy"] },
  { id: "odds", path: "/admin/odds", ready: ".cw-page-head", states: ["healthy"] },
  { id: "limits", path: "/admin/limits", ready: ".cw-page-head", states: ["healthy"] },
  { id: "season", path: "/admin/season", ready: ".cw-page-head", states: ["healthy"] },
  { id: "bowl-pool", path: "/admin/bowl-pool", ready: ".cw-page-head", states: ["healthy", "attention"] },
];

for (const view of PAGES) {
  for (const state of view.states) {
    // Night on a phone for each page's first state (coverage.ts).
    for (const { theme, label, width } of shots({ night: state === view.states[0] })) {
      test(`Commissioner ${view.id} ${state} ${theme} at ${label}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await signIn(page, theme);
        await serve(page, state);
        await settle(page, view.ready, view.path);
        await holdStill(page);
        await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((image) => { (image as HTMLImageElement).loading = "eager"; }));
        await imagesLoaded(page);
        await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode().catch(() => undefined))));
        await settleNetwork(page);
        await expect(page).toHaveScreenshot(`commissioner-${view.id}-${state}-${theme}-${label}.png`, { fullPage: true });
      });
    }
  }
}

// The Players, Email center (reminders) and Trophy room pages.
for (const [name, path, ready] of [["players", "/admin/players", "h1, h2"], ["reminders", "/admin/reminders", "h1, h2"], ["trophy-room", "/trophy-room", "table"]] as const) {
  for (const { theme, label, width } of shots({ night: true })) {
    test(`Commissioner ${name} ${theme} at ${label}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signIn(page, theme);
      await serve(page, "healthy");
      await page.goto(path);
      await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 });
      await page.evaluate(() => document.fonts.ready);
      await page.reload();
      await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 });
      await page.evaluate(() => document.fonts.ready);
      if (path.startsWith("/admin")) await expect(page.locator(".cw-shell[data-status=ready]")).toBeAttached({ timeout: 30_000 });
      await holdStill(page);   // the dial settles
      await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((image) => { (image as HTMLImageElement).loading = "eager"; }));
      await imagesLoaded(page);
      await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode().catch(() => undefined))));
      await settleNetwork(page);
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
      await expect(page).toHaveScreenshot(`commissioner-${name}-${theme}-${label}.png`, { fullPage: true });
    });
  }
}

// The Email center with the email image studio open on the Bowl Pool opening announcement: its subject and phone message are shown as fixed words (not edit boxes),
// beside the "Send this to my email and phone" button and the email itself.
for (const { theme, label, width } of shots()) {
  test(`Commissioner reminders Bowl announcement preview ${theme} at ${label}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, theme);
    await serve(page, "healthy");
    await page.route("**/api/admin/reminder-templates", (route) => route.fulfill({ json: { templates: [] } }));
    await page.route("**/api/admin/reminders/preview", async (route) => {
      const { templateId } = route.request().postDataJSON();
      return route.fulfill({ json: templateId === "bowl_pool_open" ? BOWL_OPENING_PREVIEW : { html: "<p>Sample</p>", images: [], source: "Sample", warning: "", templateId } });
    });
    await page.goto("/admin/reminders");
    await expect(page.getByRole("heading", { name: "Email image studio" })).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.getByRole("button", { name: "Open email image studio" }).click();
    await page.getByRole("group", { name: "Email type" }).getByRole("button", { name: /Bowl Pool opening announcement/ }).click();
    await expect(page.getByText("Phone notification")).toBeVisible({ timeout: 30_000 });
    await expect(page.frameLocator("iframe").getByRole("heading", { name: "The Bowl Pool is open" })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".cw-shell[data-status=ready]")).toBeAttached({ timeout: 30_000 });
    await holdStill(page);
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    await expect(page).toHaveScreenshot(`commissioner-reminders-bowl-message-${theme}-${label}.png`, { fullPage: true });
  });
}

// A preview still drawing never holds the Email type chips: with the first email's images slow to arrive, another email can be chosen and shows.
test("Commissioner email studio switches email while a preview is still drawing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await page.route("**/api/admin/reminder-templates", (route) => route.fulfill({ json: { templates: [] } }));
  await page.route("**/api/admin/reminders/preview", async (route) => {
    const { templateId } = route.request().postDataJSON();
    if (templateId !== "bowl_pool_open") return;   // never answers: the first preview is still drawing
    return route.fulfill({ json: BOWL_OPENING_PREVIEW });
  });
  await page.goto("/admin/reminders");
  await page.getByRole("button", { name: "Open email image studio" }).click({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Rendering images…" })).toBeVisible({ timeout: 30_000 });
  const chip = page.getByRole("group", { name: "Email type" }).getByRole("button", { name: /Bowl Pool opening announcement/ });
  await expect(chip).toBeEnabled();
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(page.frameLocator("iframe").getByRole("heading", { name: "The Bowl Pool is open" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Refresh preview" })).toBeEnabled();
});

// The score-polling chart (Odds credits page): the first nine windows in percentages, with the emergency windows as one count.
for (const [label, width] of [["phone-390", 390], ["desktop-1280", 1280]] as const) {
  test(`Commissioner polling chart day at ${label}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, "day");
    await serve(page, "healthy");
    await settle(page, ".cw-page-head", "/admin/odds");
    const section = page.locator("section[aria-label='Fresh finals picked up by polling ladder']");
    await expect(section.locator("svg")).toBeVisible({ timeout: 30_000 });
    await holdStill(page, section);
    await expect(section).toHaveScreenshot(`commissioner-polling-chart-day-${label}.png`);
  });
}

// Tapping a bar on a phone: the finger lifting is not the pointer leaving, so the bar's details stay up until a tap lands outside the chart.
test("a tapped bar in the polling chart keeps its details after the finger lifts, and a tap elsewhere puts them away", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await settle(page, ".cw-page-head", "/admin/odds");
  const section = page.locator("section[aria-label='Fresh finals picked up by polling ladder']");
  const plot = section.locator(".dash-plot svg");
  await expect(plot).toBeVisible({ timeout: 30_000 });
  await plot.evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    const init = { bubbles: true, clientX: box.left + box.width * 0.4, clientY: box.top + box.height * 0.5, pointerType: "touch" as const, isPrimary: true };
    svg.dispatchEvent(new PointerEvent("pointerdown", init));
    svg.dispatchEvent(new PointerEvent("pointerup", init));
    svg.dispatchEvent(new PointerEvent("pointerleave", { ...init, bubbles: false }));
  });
  await expect(section.locator(".dash-tip")).toBeVisible();
  await page.locator(".cw-page-head").dispatchEvent("pointerdown", { bubbles: true });
  await expect(section.locator(".dash-tip")).toHaveCount(0);
});

// The score-checking line on the Odds credits page: Normal, and the three schedules the low-balance rule can switch to, each with its reason in plain words.
for (const tier of ["normal", "lean", "minimal", "paused"] as const) {
  for (const [label, width] of [["phone-390", 390], ["desktop-1280", 1280]] as const) {
    test(`Commissioner score checking ${tier} day at ${label}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signIn(page, "day");
      await serve(page, tier === "normal" ? "healthy" : tier);
      await settle(page, ".cw-page-head", "/admin/odds");
      const section = page.locator("section[aria-label='Monthly provider credit usage']");
      await expect(section.locator("svg").first()).toBeVisible({ timeout: 30_000 });
      await page.addStyleTag({ content: ".mobile-primary-nav { visibility: hidden !important; }" });
      await holdStill(page, section);
      await expect(section).toHaveScreenshot(`commissioner-score-checking-${tier}-day-${label}.png`);
    });
  }
}

// The provider cost chart (Odds credits page): credits per game as 15- and 30-day moving averages.
for (const [label, width] of [["phone-390", 390], ["desktop-1280", 1280]] as const) {
  test(`Commissioner provider cost chart day at ${label}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, "day");
    await serve(page, "healthy");
    await settle(page, ".cw-page-head", "/admin/odds");
    const section = page.locator("section[aria-label^='Provider cost']");
    await expect(section.locator("svg")).toBeVisible({ timeout: 30_000 });
    await page.addStyleTag({ content: ".mobile-primary-nav { visibility: hidden !important; }" });
    await holdStill(page, section);
    await expect(section).toHaveScreenshot(`commissioner-provider-cost-day-${label}.png`);
  });
}

// Less copy up front (owner, 2026-11-29): each control a short name; its explanation behind a small "i" that opens under it and closes again.
test("Health's controls are short names, each explanation behind an i that opens and closes in place", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await settle(page, ".cw-page-head", "/admin/health");
  const plate = page.getByRole("region", { name: "Emergency switches" });
  await expect(plate.getByRole("button", { name: "Run score check" })).toBeVisible({ timeout: 30_000 });
  await expect(plate.getByText("Costs 2 odds credits", { exact: false })).toHaveCount(0);
  const about = plate.getByRole("button", { name: "About Check final scores" });
  await about.click();
  await expect(about).toHaveAttribute("aria-expanded", "true");
  await expect(plate.getByText("Skips the automatic score schedule. Costs 2 odds credits.")).toBeVisible();
  await about.click();
  await expect(plate.getByText("Skips the automatic score schedule. Costs 2 odds credits.")).toHaveCount(0);
});

// The watchdog panel on the Health page: the warnings the automation worked around, or the plain "No warnings this week". By day only: the
// Commissioner's desk is the same by night (a night picture was the day one to the pixel; removed 2026-12-15).
for (const [state, theme] of [["quiet", "day"], ["attention", "day"]] as const) {
  for (const [label, width] of [["phone-390", 390], ["desktop-1280", 1280]] as const) {
    test(`Commissioner watchdog warnings ${state} ${theme} at ${label}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signIn(page, theme);
      await serve(page, state);
      await settle(page, ".cw-page-head", "/admin/health");
      const section = page.locator("section.cd-plate").filter({ has: page.getByRole("heading", { name: /warnings this week/i }) });
      await expect(section.getByRole("heading", { name: state === "quiet" ? "No warnings this week" : /^Warnings this week/ })).toBeVisible({ timeout: 30_000 });
      await holdStill(page, section);
      await expect(section).toHaveScreenshot(`commissioner-watchdog-warnings-${state}-${theme}-${label}.png`);
    });
  }
}

// The last-resort final entry (Game day → Fix something → Game Exceptions): an NFL game still not final past the score provider's three-day window.
// It is answered from this fixture only, so the other Game day shots keep their baselines.
const OVERDUE_GAME = { id: "g-overdue", awayTeam: "Cleveland Browns", homeTeam: "Pittsburgh Steelers", week: "Week 4", kickoffAt: "2026-09-28T17:00:00Z" };

async function openLastResortFinal(page: Page) {
  await page.route("**/api/admin/game-exceptions", (route) => route.fulfill({ json: { exceptions: [], recordableGames: [OVERDUE_GAME], manualFinalGames: [OVERDUE_GAME] } }));
  await settle(page, ".cw-page-head", "/admin/gameday");
  const block = page.locator("#verified-final");
  await expect(block).toBeVisible({ timeout: 30_000 });
  await block.getByRole("button", { name: /Cleveland Browns at Pittsburgh Steelers/ }).click();
  await block.getByLabel("Cleveland Browns").fill("20");
  await block.getByLabel("Pittsburgh Steelers").fill("17");
  await block.getByLabel("Where you checked it").fill("NFL.com box score");
  await block.getByLabel("Where you checked it").blur();
  return block;
}

for (const { theme, label, width } of shots()) {
  test(`Commissioner last-resort final entry ${theme} at ${label}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, theme);
    await serve(page, "healthy");
    const block = await openLastResortFinal(page);
    await expect(block.getByRole("button", { name: "Save verified final" })).toBeEnabled();
    await holdStill(page, block);
    await expect(block).toHaveScreenshot(`commissioner-last-resort-final-${theme}-${label}.png`);
  });
}

test("Commissioner last-resort final asks first, then sends the scores and the note, and says what was graded", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  let sent: unknown = null;
  await page.route("**/api/admin/verified-final", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: { message: "Final saved: 20 to 17. 3 ATS and 1 Survivor pick graded." } });
  });
  const block = await openLastResortFinal(page);
  const button = block.getByRole("button", { name: "Save verified final" });
  let asked = "";
  page.once("dialog", (dialog) => { asked = dialog.message(); void dialog.dismiss(); });
  await button.click();
  await expect.poll(() => asked).toContain("Cleveland Browns 20, Pittsburgh Steelers 17");
  expect(sent, "declining the question sends nothing").toBeNull();
  page.once("dialog", (dialog) => { void dialog.accept(); });
  await button.click();
  await expect(page.getByText("Final saved: 20 to 17. 3 ATS and 1 Survivor pick graded.")).toBeVisible();
  expect(sent).toEqual({ gameId: "g-overdue", awayScore: 20, homeScore: 17, source: "NFL.com box score" });
});

// Record a disruption shows one week at a time, the nearest first (owner, 2026-12-03: the rest of the season in one list was too much).
const REMAINING_GAMES = [
  { id: "r1", awayTeam: "Kansas City Chiefs", homeTeam: "Los Angeles Rams", week: "Week 13", kickoffAt: "2026-12-04T01:15:00Z" },
  { id: "r2", awayTeam: "Detroit Lions", homeTeam: "Atlanta Falcons", week: "Week 13", kickoffAt: "2026-12-06T18:00:00Z" },
  { id: "r3", awayTeam: "Green Bay Packers", homeTeam: "New Orleans Saints", week: "Week 13", kickoffAt: "2026-12-06T21:25:00Z" },
  { id: "r4", awayTeam: "Philadelphia Eagles", homeTeam: "Arizona Cardinals", week: "Week 14", kickoffAt: "2026-12-11T01:15:00Z" },
  { id: "r5", awayTeam: "Miami Dolphins", homeTeam: "Buffalo Bills", week: "Week 14", kickoffAt: "2026-12-13T18:00:00Z" },
  { id: "r6", awayTeam: "Dallas Cowboys", homeTeam: "New York Giants", week: "Week 15", kickoffAt: "2026-12-20T18:00:00Z" },
];

async function openDisruptions(page: Page) {
  await page.route("**/api/admin/game-exceptions", (route) => route.fulfill({ json: { exceptions: [], recordableGames: REMAINING_GAMES, manualFinalGames: [] } }));
  await settle(page, ".cw-page-head", "/admin/gameday");
  const block = page.locator(".cd-block").filter({ hasText: "Record a disruption" });
  await expect(block).toBeVisible({ timeout: 30_000 });
  return block;
}

test("Record a disruption shows one week's games at a time, the nearest week first, and the arrows step through the weeks", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 860 });
  await signIn(page, "day");
  await serve(page, "healthy");
  const block = await openDisruptions(page);
  const games = block.getByRole("group", { name: "Game" }).getByRole("button");
  const week = block.getByRole("group", { name: "Week" });
  await expect(week.locator("b")).toHaveText("Week 13");
  await expect(games).toHaveCount(3);
  await expect(games.first()).toContainText("Kansas City Chiefs at Los Angeles Rams");
  await games.nth(1).click();
  await expect(block.getByRole("button", { name: "Postponed" })).toBeEnabled();
  await week.getByRole("button", { name: "Next: Week 14" }).click();
  await expect(week.locator("b")).toHaveText("Week 14");
  await expect(games).toHaveCount(2);
  await expect(block.getByRole("button", { name: "Postponed" }), "a game picked in another week is let go").toBeDisabled();
  await week.getByRole("button", { name: "Next: Week 15" }).click();
  await expect(games).toHaveCount(1);
  await expect(week.getByRole("button", { name: "Next: none" })).toBeDisabled();
});

for (const { theme, label, width } of shots()) {
  test(`Commissioner record a disruption by week ${theme} at ${label}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, theme);
    await serve(page, "healthy");
    const block = await openDisruptions(page);
    await holdStill(page, block);
    await expect(block).toHaveScreenshot(`commissioner-disruption-by-week-${theme}-${label}.png`);
  });
}

// The wheel has ten spokes, each opening its own page; the old tabs' tools are all still there, as plain sections (no fold-down drawers).
test("Commissioner wheel: ten spokes, each opens its page, and the tools are in view", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await settle(page, ".cw-hub");
  const spokes = page.locator(".cw-spoke");
  await expect(spokes).toHaveCount(10);
  expect((await spokes.locator(".cw-name").allInnerTexts()).map((text) => text.trim())).toEqual(["Game day", "Health", "Messages", "Players", "Bowl Pool", "Season", "Pool stats", "Odds credits", "Free limits", "Workshop"]);
  await expect(async () => {
    await page.getByRole("button", { name: /^Game day:/ }).click();
    await expect(page).toHaveURL(/\/admin\/gameday$/, { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Game day" })).toBeFocused();
  for (const title of ["Fix a game", "Checks and manual runs"]) await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
  await expect(page.locator(".commissioner-diagnostics")).toHaveCount(0);   // the old fold-down drawers
  await page.goto("/admin/health");
  await expect(page.getByRole("heading", { level: 2, name: "Emergency switches" })).toBeVisible({ timeout: 30_000 });
  await page.goto("/admin/season");
  await expect(page.getByRole("heading", { level: 2, name: "Season readiness checks" })).toBeVisible({ timeout: 30_000 });
});

// No drop-down menus and no fold-down sections anywhere in the Commissioner area: every choice is made by tapping the thing itself.
test("Commissioner pages have no drop-downs or folds", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, "day");
  await serve(page, "attention");
  for (const path of ["/admin/gameday", "/admin/health", "/admin/reminders", "/admin/players", "/admin/bowl-pool", "/admin/season", "/admin/stats", "/admin/odds", "/admin/limits"]) {
    await page.goto(path);
    await expect(page.locator(".cw-shell[data-status=ready]")).toBeAttached({ timeout: 30_000 });
    await settleNetwork(page);
    await expect(page.locator("main select, main details"), path).toHaveCount(0);
  }
  await page.goto("/admin/reminders");
  await page.getByRole("button", { name: "Open email image studio" }).click();
  await expect(page.getByRole("group", { name: "Email type" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("main select, main details")).toHaveCount(0);
});

// The hub counts what needs the Commissioner and opens the list; each line goes to the page that fixes it.
test("Commissioner wheel: Needs you lists what needs attention, with a way there", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "attention");
  await settle(page, ".cw-hub");
  const hub = page.locator(".cw-hub");
  await expect(hub.locator("b")).toHaveText("2", { timeout: 30_000 });
  await hub.click();
  const sheet = page.getByRole("dialog", { name: "Needs you" });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".cw-needs li")).toHaveCount(2);
  await holdStill(page);
  await expect(page).toHaveScreenshot("commissioner-wheel-needs-you-day-phone-390.png");
  await sheet.getByRole("link", { name: "Go" }).last().click();
  await expect(page).toHaveURL(/\/admin\/health$/);
});

// The Handbook is retired (owner, 2026-11-29: the constitution is the clubhouse's rule book now): no Handbook button on any Commissioner page.
test("the Commissioner bar has no Handbook: the pool's constitution is the clubhouse's rule book", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await settle(page, ".cw-hub");
  await expect(page.getByRole("button", { name: "Handbook" })).toHaveCount(0);
});

// The dial: drag and let go opens the page in the middle; sliding up off the dial before letting go cancels; the arrow keys turn it one page;
// the Wheel button goes home; the browser's Back button returns to the page before.
test("Commissioner dial: drag to open, slide up to cancel, keys, Wheel and Back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 860 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await settle(page, ".cw-page-head", "/admin/health");
  const dial = page.locator(".cw-dial");
  await expect(dial.locator(".cw-dk[aria-current=page]")).toHaveAttribute("aria-label", /^Health/);
  await holdStill(page);
  const box = (await dial.boundingBox())!;
  const middle = { x: box.x + box.width / 2, y: box.y + 36 };
  const drag = async (dx: number, dy = 0) => {
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down();
    for (let step = 1; step <= 10; step += 1) await page.mouse.move(middle.x + (dx * step) / 10, middle.y + (dy * step) / 10);
    await page.waitForTimeout(200);   // hold still, so letting go is not a flick
    await page.mouse.up();
  };
  const gap = await page.evaluate(() => Math.min(64, Math.max(36, (window.innerWidth - 150) / 4)));
  await drag(-gap, -box.height);   // slide up off the dial: nothing opens
  await page.waitForTimeout(400);
  await expect(page).toHaveURL(/\/admin\/health$/);
  await drag(-gap);   // one notch to the left brings the next page, Messages, to the middle
  await expect(page).toHaveURL(/\/admin\/reminders$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Messages" })).toBeVisible();
  await page.locator("body").press("ArrowLeft");
  await expect(page).toHaveURL(/\/admin\/health$/, { timeout: 30_000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/reminders$/, { timeout: 30_000 });
  await dial.getByRole("link", { name: "Back to the wheel" }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
  await expect(page.locator(".cw-dial")).toHaveCount(0);
});

// The dial stays at the foot of the screen on a short page: a page still reading its numbers (owner, 2026-12-03: it once sat mid-screen under
// "Reading the accounts…").
test("the Commissioner dial sits at the bottom of the screen while a page is still loading", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 860 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await page.route("**/api/admin/account-capacity", () => {});   // never answers: the page stays on "Reading the accounts…"
  await page.goto("/admin/limits");
  await expect(page.getByText("Reading the accounts…")).toBeVisible({ timeout: 30_000 });
  const dial = (await page.locator(".cw-dial").boundingBox())!;
  expect(Math.abs(dial.y + dial.height - 860)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

// The wheel and the dial fit a small phone: nothing off screen, no sideways scrolling.
for (const width of [360, 390]) {
  test(`Commissioner wheel and dial fit on screen (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await signIn(page, "day");
    await serve(page, "healthy");
    await settle(page, ".cw-hub");
    const wheel = (await page.locator(".cw-wheel").boundingBox())!;
    expect(wheel.x).toBeGreaterThanOrEqual(0);
    expect(wheel.x + wheel.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.goto("/admin/gameday");
    await expect(page.locator(".cw-dial")).toBeVisible({ timeout: 30_000 });
    await holdStill(page);
    const label = (await page.locator(".cw-dial-label").boundingBox())!;
    expect(label.x).toBeGreaterThanOrEqual(0);
    expect(label.x + label.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

// No Commissioner page is wider than a phone: anything wider lets an iPhone zoom out past full width (the Odds credits chart's
// screen-reader table once did).
test("no Commissioner page is wider than a 390 phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "day");
  await serve(page, "healthy");
  for (const path of ["/admin", "/admin/gameday", "/admin/health", "/admin/reminders", "/admin/players", "/admin/bowl-pool", "/admin/season", "/admin/stats", "/admin/odds", "/admin/limits", "/admin/workshop", "/admin/workshop/lab"]) {
    await page.goto(path);
    await expect(page.locator(".cw-shell[data-status=ready]")).toBeAttached({ timeout: 30_000 });
    await holdStill(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
  }
});

// The all-time table has just wins and hit rate, and each sorts on its own: Connor has the best hit rate, Tyler the most wins. Hit rate
// ranks players with enough picks first, so a young player with a high rate sits under them.
test("Trophy room: wins and hit rate sort independently", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await page.goto("/trophy-room");
  const table = page.locator(".trophy-table");
  await expect(table).toBeVisible({ timeout: 30_000 });
  const firstName = () => table.locator("tbody th[scope=row]").first().innerText();
  await expect(table.locator("thead th")).toHaveText(["Rank", "Player", "Wins", "Hit rate ▼", "Perfect Weeks"]);
  expect(await firstName()).toBe("Connor");
  await table.getByRole("button", { name: /^Wins/ }).click();
  expect(await firstName()).toBe("Tyler");
  await expect(table.locator("thead th").nth(2)).toHaveAttribute("aria-sort", "descending");
  await expect(table.locator("thead th").nth(3)).toHaveAttribute("aria-sort", "none");
  await table.getByRole("button", { name: /^Wins/ }).click();
  expect(await firstName()).not.toBe("Tyler");
  await table.getByRole("button", { name: /^Hit rate/ }).click();
  expect(await firstName()).toBe("Connor");
  // Al (20 wins, .588 on 34 picks) is under the pick minimum, so a hit-rate sort puts him after the qualified players.
  const names = await table.locator("tbody th[scope=row]").allInnerTexts();
  expect(names.indexOf("Al")).toBeGreaterThan(names.indexOf("Ron"));
  // Perfect Weeks (how many 2-0 weeks in all): Tyler 14, Connor 12, Gary 9, Rick 6, and the players with no completed weeks last.
  await table.getByRole("button", { name: /^Perfect Weeks/ }).click();
  expect((await table.locator("tbody th[scope=row]").allInnerTexts()).slice(0, 4)).toEqual(["Tyler", "Connor", "Gary", "Rick"]);
  await expect(table.locator("tbody tr").first().locator("td").last()).toHaveText("14");
});

// The Trophy Room's table carries each player's streaks, as now / best: Tyler has gone 9 weeks in a row with a win (best 23) and none 2-0 right now (best 5).
test("Trophy room: the table shows each player's streaks", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await page.goto("/trophy-room");
  await page.getByRole("button", { name: "Other Stats" }).click();   // the streaks are in the second view of the table
  const row = page.locator(".trophy-table tbody tr").filter({ has: page.getByRole("rowheader", { name: "Tyler" }) });
  await expect(row.getByLabel("Shutout Free Weeks in a Row: 9 now, 23 best")).toBeVisible({ timeout: 30_000 });
  await expect(row.getByLabel("Perfect Weeks in a Row: 0 now, 5 best")).toBeVisible();
  const noPicks = page.locator(".trophy-table tbody tr").filter({ has: page.getByRole("rowheader", { name: "Zac" }) });
  await expect(noPicks.getByLabel("Shutout Free Weeks in a Row: none yet")).toBeVisible();
});

// The second view of the table: streaks, games decided by half a point (wins, losses and hit rate) and pushes picked, ranked on the sorted column with
// ties sharing a place (Ron, Al, Dana and Zac have no streaks, so they are all tied for 5th).
for (const [label, width] of [["phone-390", 390], ["desktop-1280", 1280]] as const) {
  test(`Trophy room: the Other Stats view at ${label}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, "day");
    await serve(page, "healthy");
    await page.goto("/trophy-room");
    const table = page.locator(".trophy-table");
    await expect(table).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Other Stats" }).click();
    await expect(table.locator("thead th")).toHaveText(["", "Regular Season Streaks", "Decided by a half point", "", "Player ▲", "Shutout Free Weeks in a Row", "Perfect Weeks in a Row", "Wins", "Losses", "Hit rate", "Pushes picked"]);
    // no places on this page: players are listed A to Z until a column is chosen
    await expect(table.locator(".trophy-rank")).toHaveCount(0);
    expect(await table.locator("tbody th[scope=row]").allInnerTexts()).toEqual(["Al", "Connor", "Dana", "Gary", "Rick", "Ron", "Tyler", "Zac"]);
    const tyler = table.locator("tbody tr").filter({ has: page.getByRole("rowheader", { name: "Tyler" }) });
    await expect(tyler.locator("td").nth(2)).toHaveText("6");   // half-point wins
    await expect(tyler.locator("td").nth(3)).toHaveText("4");   // half-point losses
    await expect(tyler.locator("td").nth(4)).toHaveText(".600");   // half-point hit rate: 6 wins in 10 games
    await expect(tyler.locator("td").nth(5)).toHaveText("3");   // pushes picked
    await table.getByRole("button", { name: /^Pushes picked/ }).click();
    expect(await table.locator("tbody th[scope=row]").first().innerText()).toBe("Connor");   // 4 pushes
    await table.getByRole("button", { name: /^Shutout Free Weeks in a Row/ }).click();
    expect(await table.locator("tbody th[scope=row]").first().innerText()).toBe("Tyler");   // best run 23
    await table.getByRole("button", { name: /^Player/ }).click();
    expect(await table.locator("tbody th[scope=row]").first().innerText()).toBe("Al");   // back to A to Z
    await table.getByRole("button", { name: /^Player/ }).click();
    expect(await table.locator("tbody th[scope=row]").first().innerText()).toBe("Zac");   // a second tap reverses
    await table.getByRole("button", { name: /^Player/ }).click();
    await page.addStyleTag({ content: ".mobile-primary-nav { visibility: hidden !important; }" });
    await expect(page.locator("#all-time")).toBeVisible();
    await expect(page.locator("section[aria-labelledby=all-time]")).toHaveScreenshot(`commissioner-trophy-room-more-${label}.png`);
  });
}

// Pool stats: a row of names, the league first; choosing a player swaps every figure, including the most picked team.
test("Pool stats: the names show the league or one player's own stats", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await page.goto("/admin/stats");
  const section = page.locator("[aria-labelledby=pool-stats-title]");
  const names = section.getByRole("group", { name: "Show" });
  await expect(names.getByRole("button", { name: "The league" })).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  await expect(section.locator(".pool-stats-tiles").first()).toContainText("2,418–2,077");
  await expect(section.locator(".pool-stats-tiles").first()).toContainText("Kansas City Chiefs");
  await expect(section.getByRole("heading", { name: "Donut Free Weeks" })).toHaveCount(0);   // the league has no streak boards: the streaks are in the Trophy Room
  await expect(section.getByText("Neutral site")).toHaveCount(0);
  await expect(section.locator(".pool-stats-tiles").first()).toContainText("+1,136.5");   // Net pts is the third headline; Perfect weeks is gone
  await expect(section.locator(".pool-stats-tiles").first()).not.toContainText("Perfect weeks");
  await expect(section.getByText("Coin flip", { exact: true })).toHaveCount(0);   // the .500 line has no name on it
  await expect(section.getByRole("heading", { name: "Hit rate by season" })).toBeVisible();   // the league has its seasons too
  // Two team tables share the sort buttons' look: the teams picked, and under it the teams faded (picked against).
  const teamBlock = section.locator(".pool-stats-block").filter({ has: page.getByRole("button", { name: /^Picked(?! against)/ }) });
  await expect(section.getByRole("heading", { name: "Most picked teams" })).toBeVisible();
  await teamBlock.getByRole("button", { name: /^Hit rate/ }).click();   // the same five-team table, now the five with the best hit rate
  await expect(section.getByRole("heading", { name: "Best hit rate teams" })).toBeVisible();
  await teamBlock.getByRole("button", { name: /^Picked(?! against)/ }).click();
  await expect(section.getByRole("heading", { name: "Most picked teams" })).toBeVisible();
  // Pressing the chosen column again turns the table over: the five least picked, then the five with the lowest hit rate; once more turns it back.
  const teamRows = teamBlock.locator("tbody th .pool-team-full");
  await expect(teamRows.first()).toHaveText("Kansas City Chiefs");
  await expect(teamBlock.getByRole("button", { name: /^Picked(?! against)/ })).toContainText("▼");
  await teamBlock.getByRole("button", { name: /^Picked(?! against)/ }).click();
  await expect(section.getByRole("heading", { name: "Least picked teams" })).toBeVisible();
  await expect(teamBlock.getByRole("button", { name: /^Picked(?! against)/ })).toContainText("▲");
  await expect(teamBlock.locator("th[aria-sort=ascending]")).toHaveCount(1);
  await expect(teamRows).toHaveText(["Detroit Lions", "San Francisco 49ers", "Philadelphia Eagles", "Buffalo Bills", "Kansas City Chiefs"]);
  await teamBlock.getByRole("button", { name: /^Picked(?! against)/ }).click();
  await expect(section.getByRole("heading", { name: "Most picked teams" })).toBeVisible();
  await expect(teamBlock.getByRole("button", { name: /^Picked(?! against)/ })).toContainText("▼");
  await teamBlock.getByRole("button", { name: /^Hit rate/ }).click();
  await expect(section.getByRole("heading", { name: "Best hit rate teams" })).toBeVisible();   // another column starts at the top again
  await teamBlock.getByRole("button", { name: /^Hit rate/ }).click();
  await expect(section.getByRole("heading", { name: "Lowest hit rate teams" })).toBeVisible();
  await expect(teamRows).toHaveText(["San Francisco 49ers", "Philadelphia Eagles", "Detroit Lions", "Buffalo Bills", "Kansas City Chiefs"]);
  await teamBlock.getByRole("button", { name: /^Picked(?! against)/ }).click();   // back to Picked: highest first
  await expect(section.getByRole("heading", { name: "Most picked teams" })).toBeVisible();
  // Under it, the same table for the teams faded: its own sort, its own switch.
  const fadedBlock = section.locator(".pool-stats-block").filter({ has: page.getByRole("button", { name: /^Picked against/ }) });
  await expect(section.getByRole("heading", { name: "Most faded teams" })).toBeVisible();
  await expect(fadedBlock.locator("tbody th .pool-team-full").first()).toHaveText("New England Patriots");
  await fadedBlock.getByRole("button", { name: /^Hit rate/ }).click();
  await expect(section.getByRole("heading", { name: "Best teams to fade" })).toBeVisible();
  await expect(section.getByRole("heading", { name: "Most picked teams" })).toBeVisible();   // the picked table keeps its own sort
  await fadedBlock.getByRole("button", { name: /^Hit rate/ }).click();
  await expect(section.getByRole("heading", { name: "Worst teams to fade" })).toBeVisible();
  await fadedBlock.getByRole("button", { name: /^Picked against/ }).click();
  await expect(section.getByRole("heading", { name: "Most faded teams" })).toBeVisible();
  await names.getByRole("button", { name: "Connor" }).click();
  await expect(section.locator(".pool-stats-tiles").first()).toContainText("644–466");
  await expect(section.getByRole("heading", { name: "What Connor picks" })).toBeVisible();
  await expect(section.getByRole("heading", { name: "Regular season streaks" })).toHaveCount(0);   // streaks live in the Trophy Room, not here
  await expect(section.getByRole("heading", { name: "Hit rate by season" })).toBeVisible();
  await expect(section.getByText("Side of the spread")).toHaveCount(0);   // the splits are one plain list: Favorites, Underdogs, Pick'em, Home, Away
  await expect(section.locator(".pool-stats-block").filter({ hasText: "What Connor picks" }).locator("tbody th")).toHaveText(["Favorites", "Underdogs", "Home", "Away", "International"]);
  await names.getByRole("button", { name: "Rick" }).click();
  await expect(section.locator(".pool-stats-tiles").first()).toContainText("3 teams tied");
  await expect(section.locator(".pool-stats-tiles").first()).toContainText("−62");   // under the number overall
});

// Each of the two tables has its own All-time / This season switch at the top right of its card.
test("Pool stats: the splits and teams tables each switch between all-time and this season", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await page.goto("/admin/stats");
  const section = page.locator("[aria-labelledby=pool-stats-title]");
  const splitsBlock = section.locator(".pool-stats-block").filter({ has: page.getByRole("heading", { name: /^What .* picks$/ }) });
  // Found by title, since an empty table has no sort buttons.
  const teamBlock = section.locator(".pool-stats-block").filter({ has: page.getByRole("heading", { name: /picked teams$|hit rate teams$/ }) });
  const fadedBlock = section.locator(".pool-stats-block").filter({ has: page.getByRole("heading", { name: /faded teams$|to fade$/ }) });
  const fadedSwitch = fadedBlock.getByRole("group", { name: /all-time or this season/ });
  const splitsSwitch = splitsBlock.getByRole("group", { name: /all-time or this season/ });
  const teamsSwitch = teamBlock.getByRole("group", { name: /all-time or this season/ });
  await expect(splitsSwitch.getByRole("button", { name: "All-time" })).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  await expect(teamsSwitch.getByRole("button", { name: "All-time" })).toHaveAttribute("aria-pressed", "true");
  // The switch sits at the top right, level with the title.
  const title = await teamBlock.getByRole("heading").boundingBox();
  const toggle = await teamsSwitch.boundingBox();
  const card = await teamBlock.boundingBox();
  expect(toggle!.x + toggle!.width).toBeGreaterThan(card!.x + card!.width - 40);
  expect(toggle!.y).toBeLessThan(title!.y + title!.height);
  await expect(teamBlock.locator("tbody th .pool-team-full").first()).toHaveText("Kansas City Chiefs");
  await teamsSwitch.getByRole("button", { name: "This season" }).click();
  await expect(teamBlock.locator("tbody th .pool-team-full")).toHaveText(["Buffalo Bills", "Kansas City Chiefs", "Las Vegas Raiders", "Detroit Lions", "Philadelphia Eagles"]);
  await expect(splitsBlock.locator("tbody tr").first()).toContainText("1270–1048");   // the other table keeps its own choice
  await expect(fadedBlock.locator("tbody th")).toHaveCount(5);   // so does the faded table under it
  await fadedSwitch.getByRole("button", { name: "This season" }).click();
  await expect(fadedBlock.locator("tbody th .pool-team-full")).toHaveText(["New England Patriots", "New York Jets", "Carolina Panthers", "Las Vegas Raiders"]);
  await splitsSwitch.getByRole("button", { name: "This season" }).click();
  await expect(splitsBlock.locator("tbody tr").first()).toContainText("640–505");
  await section.locator(".dash-pair").screenshot({ path: test.info().outputPath("pool-stats-this-season.png") });
  await section.getByRole("group", { name: "Show" }).getByRole("button", { name: "Rick" }).click();
  await expect(teamBlock.getByText("No graded picks this season yet.")).toBeVisible();
  await expect(fadedBlock.getByText("No graded picks this season yet.")).toBeVisible();
});

// Pool stats: the teams, splits and seasons tables fit their cards at every width. A card scrolls sideways only when it truly cannot fit.
for (const width of [390, 560, 768, 1280]) {
  test(`Pool stats: the tables fit their cards without scrolling sideways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, "day");
    await serve(page, "healthy");
    await page.goto("/admin/stats");
    const section = page.locator("[aria-labelledby=pool-stats-title]");
    await expect(section.getByRole("heading", { name: "Most picked teams" })).toBeVisible({ timeout: 30_000 });
    const overflowing = await section.locator(".pool-table-wrap").evaluateAll((wraps) => wraps.filter((wrap) => wrap.scrollWidth > wrap.clientWidth + 1).length);
    expect(overflowing, "no table wider than its card").toBe(0);
    // The teams and splits tables show every row: no scroll bar, at any width.
    for (const heading of ["Most picked teams", "Most faded teams", "What the league picks"]) {
      const wrap = section.locator(".pool-stats-block").filter({ has: page.getByRole("heading", { name: heading }) }).locator(".pool-table-wrap");
      const taller = await wrap.evaluate((element) => element.scrollHeight - element.clientHeight);
      expect(taller, `${heading}: nothing to scroll`).toBeLessThanOrEqual(1);
      expect(await wrap.evaluate((element) => getComputedStyle(element).overflowY), `${heading}: not a vertical scroller`).not.toBe("scroll");
    }
  });
}

// On a phone the two team tables give team names the same room, so a name wraps in one only if it would in the other.
test("Pool stats: the picked and faded tables give team names the same width on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await page.goto("/admin/stats");
  const section = page.locator("[aria-labelledby=pool-stats-title]");
  await expect(section.getByRole("heading", { name: "Most faded teams" })).toBeVisible({ timeout: 30_000 });
  const teamWidth = (heading: RegExp) => section.locator(".pool-stats-block").filter({ has: page.getByRole("heading", { name: heading }) }).locator("thead th").first().evaluate((th) => Math.round(th.getBoundingClientRect().width));
  const picked = await teamWidth(/picked teams$/), faded = await teamWidth(/faded teams$/);
  expect(faded, "the Team column is the same width in both").toBe(picked);
  await section.locator(".dash-pair").screenshot({ path: test.info().outputPath("pool-stats-phone-teams.png") });
});

// Pool stats on a wide screen: the splits, teams and faded teams tables sit three across and line up exactly, header and every row, for the
// league and for a player (the sort buttons never make a header taller; the heavier line before Home never pushes a row down; teams go by
// nickname so no row wraps).
test("Pool stats: the three tables side by side line up row for row", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await page.goto("/admin/stats");
  const section = page.locator("[aria-labelledby=pool-stats-title]");
  await expect(section.getByRole("heading", { name: "Most picked teams" })).toBeVisible({ timeout: 30_000 });
  const edges = (heading: RegExp) => section.locator(".pool-stats-block").filter({ has: page.getByRole("heading", { name: heading }) })
    .locator("tr").evaluateAll((rows) => rows.map((row) => { const box = row.getBoundingClientRect(); return [Math.round(box.top), Math.round(box.bottom)]; }));
  for (const name of ["The league", "Connor"]) {
    await section.getByRole("group", { name: "Show" }).getByRole("button", { name }).click();
    const splits = await edges(/^What .* picks$/);
    const teams = await edges(/picked teams$/);
    const faded = await edges(/faded teams$/);
    expect(splits.length, `${name}: header and five rows`).toBe(6);
    expect(faded.map(([top]) => top), `${name}: the faded table lines up with the splits table`).toEqual(splits.slice(0, faded.length).map(([top]) => top));
    // A player may have picked fewer than five teams: each row the teams table has starts level with the splits row beside it.
    expect(teams.map(([top]) => top), `${name}: the teams table lines up with the splits table`).toEqual(splits.slice(0, teams.length).map(([top]) => top));
    if (name === "The league") { expect(teams, "the league: the tables end level too").toEqual(splits); expect(faded).toEqual(splits); }
  }
});

// Record / Other Stats is a two-way switch: tapping either half flips to the other view, and the halves are exactly the same size.
test("either half of the Record / Other Stats switch flips the All-Time Table", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await page.goto("/trophy-room");
  const switcher = page.getByRole("group", { name: "Table view" });
  const record = switcher.getByRole("button", { name: "Record" }), other = switcher.getByRole("button", { name: /Other\s*Stats/ });
  await expect(record).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  const [a, b] = [await record.boundingBox(), await other.boundingBox()];
  expect([Math.round(a!.width), Math.round(a!.height)], "the halves are the same size").toEqual([Math.round(b!.width), Math.round(b!.height)]);
  await record.click();   // the half that is already chosen: flips to the other view
  await expect(other).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".trophy-table")).toHaveAttribute("data-view", "more");
  await other.click();
  await expect(record).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".trophy-table")).toHaveAttribute("data-view", "record");
});

test("One player: pick a name at the top to turn the clubhouse beta on or off for that player; each card shows it as a light", async ({ page }) => {
  await signIn(page, "day");
  await serve(page, "healthy");
  const sent: unknown[] = [];
  await page.route("**/api/admin/players", async (route) => {
    if (route.request().method() === "PATCH") { sent.push(route.request().postDataJSON()); return route.fulfill({ json: { playerId: "p4", clubhouseAccess: true } }); }
    return route.fallback();
  });
  await page.goto("/admin/players");
  const one = page.getByRole("region", { name: "One player" });
  const names = one.getByRole("group", { name: "Choose a player" });
  await expect(names).toBeVisible({ timeout: 30_000 });
  // Nothing per player on the cards any more: the switch lives here, for the player picked.
  await expect(page.locator(".player-card").getByRole("button", { name: /^Clubhouse for/ })).toHaveCount(0);
  await expect(page.locator(".player-card", { hasText: "Connor" }).getByRole("list", { name: /What Connor has turned on/ })).toContainText("Clubhouse");
  await names.getByRole("button", { name: "Connor" }).click();
  await expect(one.getByRole("button", { name: "Clubhouse for Connor" })).toHaveAttribute("aria-pressed", "true");
  // The Commissioner always has the clubhouse, and an inactive player is not on the list.
  await names.getByRole("button", { name: "Gary" }).click();
  await expect(one.getByRole("button", { name: /^Clubhouse for/ })).toHaveCount(0);
  await expect(names.getByRole("button", { name: "Al" })).toHaveCount(0);
  await names.getByRole("button", { name: "Zac" }).click();
  await one.getByRole("button", { name: "Clubhouse for Zac" }).click();
  await expect.poll(() => sent).toEqual([{ playerId: "p4", clubhouseAccess: true }]);
});

test("One player opens extra picks in place: the week, how many and why; it gives them, shows them, and takes them back", async ({ page }) => {
  await signIn(page, "day");
  await serve(page, "healthy");
  const sent: unknown[] = [];
  let given: { extra: number; reason: string } | null = null;
  const week = (id: string, name: string, status: string, picksMade: number) => ({ id, name, status, open: status !== "complete", picksMade, limit: 2, extra: id === "w12" ? given?.extra ?? 0 : 0, reason: id === "w12" ? given?.reason ?? null : null, canTakeBack: id === "w12" && given !== null });
  await page.route("**/api/admin/extra-picks**", async (route) => {
    const method = route.request().method();
    if (method === "GET") return route.fulfill({ json: { weeks: [week("w11", "Week 11", "complete", 2), week("w12", "Week 12", "active", 2), week("w13", "Week 13", "upcoming", 0)] } });
    const body = route.request().postDataJSON();
    sent.push({ method, ...body });
    given = method === "POST" ? { extra: body.extra, reason: body.reason } : null;
    return route.fulfill({ json: method === "POST" ? { given: true } : { removed: true } });
  });
  await page.goto("/admin/players");
  const card = page.getByRole("region", { name: "One player" });
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /^Extra picks for/ })).toHaveCount(0);   // nothing until a player is picked
  await card.getByRole("group", { name: "Choose a player" }).getByRole("button", { name: "Zac" }).click();
  // Closed, it is one short row; nothing is loaded until it is opened.
  await expect(card.getByRole("button", { name: "Extra picks for Zac" })).toHaveAttribute("aria-expanded", "false");
  await card.getByRole("button", { name: "Extra picks for Zac" }).click();
  // The week in play, not a finished one, on a stepper (no drop-down); the open weeks are the only ones it steps through.
  const stepper = card.getByRole("group", { name: "Week" });
  await expect(stepper.locator("b")).toHaveText("Week 12");
  await expect(stepper.getByRole("button", { name: /^Previous/ })).toBeDisabled();
  await expect(stepper.getByRole("button", { name: "Next: Week 13" })).toBeEnabled();
  const give = card.getByRole("button", { name: "Give 1 extra pick" });
  await expect(give).toBeDisabled();   // a reason is needed
  await card.getByLabel("Why").fill("Bills–Bengals abandoned");
  await expect(card).toHaveScreenshot("commissioner-players-extra-picks-open.png", { maxDiffPixels: 40 });
  await give.click();
  await expect.poll(() => sent).toEqual([{ method: "POST", playerId: "p4", weekId: "w12", extra: 1, reason: "Bills–Bengals abandoned" }]);
  await expect(card.getByRole("list", { name: /Extra picks Zac has been given/ })).toContainText("Week 12 · +1 · Bills–Bengals abandoned");
  await expect(page.getByText("Zac can make 3 picks in Week 12.")).toBeVisible();
  await card.getByRole("button", { name: "Take back" }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toEqual({ method: "DELETE", playerId: "p4", weekId: "w12" });
  await expect(card.getByRole("list", { name: /Extra picks Zac has been given/ })).toHaveCount(0);
});

test("the clubhouse launch switch starts OFF and takes two taps to open the clubhouse to every player", async ({ page }) => {
  await signIn(page, "day");
  await serve(page, "healthy");
  const sent: unknown[] = [];
  await page.route("**/api/admin/players", async (route) => {
    if (route.request().method() === "PATCH") { sent.push(route.request().postDataJSON()); return route.fulfill({ json: { clubhouseOpen: true } }); }
    return route.fallback();
  });
  await page.goto("/admin/players");
  const launch = page.getByRole("group", { name: "Clubhouse for everyone" });
  await expect(launch).toContainText("Clubhouse for everyone · Off", { timeout: 30_000 });
  await launch.getByRole("button", { name: "Open to everyone" }).click();
  expect(sent).toEqual([]);   // the first tap only asks
  await launch.getByRole("button", { name: "Cancel" }).click();
  await launch.getByRole("button", { name: "Open to everyone" }).click();
  await launch.getByRole("button", { name: "Tap again to open it to everyone" }).click();
  await expect.poll(() => sent).toEqual([{ clubhouseOpen: true }]);
  await expect(launch).toContainText("Clubhouse for everyone · On");
});

// An NFL schedule change the importer may not make by itself, waiting on Game day with Keep as is (autopilot, 2026-12-03).
for (const { theme, label, width } of shots()) {
  test(`Commissioner schedule change waiting ${theme} at ${label}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, theme);
    await serve(page, "attention");
    await settle(page, ".cw-page-head", "/admin/gameday");
    const plate = page.getByRole("region", { name: "Schedule changes" });
    await expect(plate).toBeVisible({ timeout: 30_000 });
    await expect(plate).toHaveScreenshot(`commissioner-schedule-change-${theme}-${label}.png`);
  });
}

test("Keep as is on a schedule change asks first, then sends only that review, and says it will not ask again", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, "day");
  await serve(page, "attention");
  let sent: unknown = null;
  await page.route("**/api/admin/schedule-reviews", async (route) => {
    if (route.request().method() === "POST") { sent = route.request().postDataJSON(); return route.fulfill({ json: { message: "The game stays as saved. This schedule change will not ask again." } }); }
    return route.fulfill({ json: { reviews: sent ? [] : [{ id: "sr1", matchup: "DAL at PHI", week: "Week 5", title: "New time after its line locked", change: "Sun, Oct 4, 1:00 PM ET → Mon, Oct 5, 8:15 PM ET." }] } });
  });
  await settle(page, ".cw-page-head", "/admin/gameday");
  const plate = page.getByRole("region", { name: "Schedule changes" });
  const keep = plate.getByRole("button", { name: "Keep as is" });
  let asked = "";
  page.once("dialog", (dialog) => { asked = dialog.message(); void dialog.dismiss(); });
  await keep.click();
  await expect.poll(() => asked).toContain("Keep DAL at PHI as saved?");
  expect(sent, "declining the question sends nothing").toBeNull();
  page.once("dialog", (dialog) => { void dialog.accept(); });
  await keep.click();
  await expect.poll(() => sent).toEqual({ reviewId: "sr1", action: "keep" });
  await expect(plate.getByRole("status")).toHaveText("The game stays as saved. This schedule change will not ask again.");
  await expect(plate.getByRole("button", { name: "Keep as is" })).toHaveCount(0);
});

test("Season: a certified turnover reads Certified, and its i says what was kept", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await settle(page, ".cw-page-head", "/admin/season");
  const about = page.getByRole("button", { name: "About Season turnover" });
  await expect(about).toBeVisible({ timeout: 30_000 });
  await about.click();
  await expect(page.getByText(/Season turnover is certified\. Official games, lines, picks, championships, and message receipts were preserved/)).toBeVisible();
});

test("Players: a player list that cannot be reached says to check the connection", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await page.route("**/api/admin/players", (route) => route.request().method() === "GET" ? route.abort("internetdisconnected") : route.fallback());
  await page.goto("/admin/players");
  await expect(page.getByText("The player list could not be loaded. Check your connection and try again.")).toBeVisible({ timeout: 30_000 });
});

test("the clubhouse opens itself on Aug 1; a switch set by hand can be handed back to the date", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  const sent: unknown[] = [];
  await page.route("**/api/admin/players", async (route) => {
    if (route.request().method() === "PATCH") { sent.push(route.request().postDataJSON()); return route.fulfill({ json: { clubhouseOpen: false, clubhouseAuto: true } }); }
    return route.fulfill({ json: { ...PLAYERS, clubhouseOpen: true, clubhouseAuto: false } });
  });
  await page.goto("/admin/players");
  const launch = page.getByRole("group", { name: "Clubhouse for everyone" });
  await expect(launch).toContainText("Clubhouse for everyone · On", { timeout: 30_000 });
  // On a phone the two buttons drop under the name rather than squeezing it until its words spill over them (owner, 2026-12-13).
  const name = await launch.locator("h2").boundingBox();
  const buttons = await launch.locator(".cd-actions").boundingBox();
  expect(name && buttons && name.y + name.height <= buttons.y + 0.5, "the buttons sit under the name").toBe(true);
  await page.evaluate(() => document.fonts.ready);
  await expect(launch).toHaveScreenshot("commissioner-clubhouse-switch-by-hand-phone-390.png");
  await launch.getByRole("button", { name: "Follow Aug 1" }).click();
  await expect.poll(() => sent).toEqual([{ clubhouseOpen: null }]);
  await expect(launch).toContainText("Clubhouse for everyone · Off · opens Aug 1");
  await expect(launch.getByRole("button", { name: "Follow Aug 1" })).toHaveCount(0);
});

// The Commissioner's pages carry no Standings / Slate / Bowls tabs; the masthead is the way back home (owner, 2026-12-13).
test("Commissioner pages show no Standings, Slate or Bowls tabs; the masthead goes home", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await page.goto("/admin/players");
  await expect(page.locator(".cw-shell[data-status=ready]")).toBeAttached({ timeout: 30_000 });
  await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeHidden();
  await expect(page.getByRole("link", { name: "The Slate" })).toBeHidden();
  const masthead = page.getByRole("navigation", { name: "Account navigation" }).getByRole("link", { name: /Lead Pipe Locks/ });
  await expect(masthead).toHaveAttribute("href", "/");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByRole("link", { name: "The Slate" })).toBeHidden();
  await expect(page.locator(".site-nav").getByRole("link", { name: /Lead Pipe Locks/ })).toBeVisible();
});

test("the Commissioner's figures are a digital display, not split-flap cards, and read aloud as the whole value", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "healthy");
  await settle(page, ".cw-page-head", "/admin/health");
  const figure = page.locator(".cd-readout").first();
  await expect(figure).toBeVisible();
  await expect(figure.locator(".bowl-flap")).toHaveCount(0);
  // every character a cell of fourteen segments with some of them lit (the rest stay faintly there, as on a real display)
  const cells = await figure.locator(".cd-seg:not(.is-narrow)").evaluateAll((all) => all.map((cell) => [cell.querySelectorAll("polygon").length, cell.querySelectorAll(".is-on").length]));
  expect(cells.length).toBeGreaterThan(0);
  for (const [segments, lit] of cells) { expect(segments).toBe(14); expect(lit).toBeGreaterThan(0); }
  expect(await figure.getAttribute("aria-label")).toMatch(/^Lines: /);
});
