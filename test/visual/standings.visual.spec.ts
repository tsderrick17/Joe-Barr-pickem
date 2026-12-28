import { chromium, expect, test, type Page } from "@playwright/test";
import { holdStill, imagesLoaded, scrollThrough } from "./images-loaded";
import { settleNetwork, signIn } from "./session";
import { shots } from "./coverage";
import { BOWL_BY_SCENARIO, bowlResponse, homeResponse, SCENARIOS, seasonSnapshotResponse, withElevenPlayers } from "./standings-fixtures.mjs";

// The Season Snapshot chart draws and re-measures after a toggle: holdStill (images-loaded.ts) waits for its animations and for two
// matching screenshots, so a recorded baseline and a later check agree about the settled chart.
const WIDTHS = { "phone-360": 360, "phone-390": 390, "tablet-700": 700, "desktop-1280": 1280 } as const;
// Night mode is checked on the states that exercise the most styles (see coverage.ts); the narrow phone and tablet on the most crowded.
const CROWDED = new Set(["regular-in", "playoff-wildcard", "bowl-results", "commissioner-playoff"]);
const NIGHT = new Set(["regular-in", "playoff-wildcard", "commissioner", "bowl-results", "bowl-claim-open", "off-season", "skin-halloween", "skin-thanksgiving", "skin-christmas"]);

async function serve(page: Page, scenario: string) {
  // Each load here is a first showing of the day, so the Bowl flip boards spin as pictured (the test loads the page twice).
  await page.addInitScript(() => Object.keys(window.localStorage).filter((key) => key.startsWith("pickem-flips:")).forEach((key) => window.localStorage.removeItem(key)));
  const home = homeResponse(scenario);
  // Registered first so the specific routes below win: nothing under /api reaches a server.
  await page.route("**/api/**", (route) => route.fulfill({ status: 204, body: "" }));
  await page.route("**/api/home**", (route) => route.fulfill({ json: home }));
  await page.route("**/api/profile**", (route) => route.fulfill({ json: { firstName: "Tyler", isCommissioner: home.isCommissioner, showPoolChat: false } }));
  await page.route("**/api/pool-chat**", (route) => route.fulfill({ json: { messages: [] } }));
  await page.route("**/api/bowl-pool**", (route) => route.fulfill({ json: bowlResponse((BOWL_BY_SCENARIO as Record<string, Parameters<typeof bowlResponse>[0]>)[scenario]) }));
  await page.route("**/api/season-snapshot**", (route) => route.fulfill({ json: seasonSnapshotResponse(scenario) }));
  await page.route("https://placeholder.invalid/**", (route) => route.abort());
  await page.clock.install({ time: new Date(home.serverTime) });
}

async function settle(page: Page) {
  await page.goto("/");
  await expect(page.locator(".my-ticket, .season-closed-banner, .pickem-scoreboard-ledger").first()).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.reload();
  await expect(page.locator(".my-ticket, .season-closed-banner, .pickem-scoreboard-ledger").first()).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  await scrollThrough(page);
  // Lazy images below the fold load only when scrolled near; make them all load now.
  await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((image) => { (image as HTMLImageElement).loading = "eager"; }));
  await imagesLoaded(page);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode().catch(() => undefined))));
  await settleNetwork(page);
  // The Bowl Card's score tiles spin when the card first comes into view. Bring it
  // into view on purpose (a quick scroll can pass it before it has rendered), wait
  // for the tiles to land, then return to the top for the capture.
  if (await page.locator(".bowl-standings-scroll").count()) {
    await page.locator(".bowl-standings-scroll").first().scrollIntoViewIfNeeded();
    // Until the card holds still: a baseline recorded with -u takes the first frame it sees, and the card was still changing on Linux
    // at 200 ms, so recording and checking disagreed about its final look (a fixed 1.5 s pause did this before; most of it was waiting).
    await holdStill(page, page.locator(".bowl-standings-scroll").first());
  }
  await page.waitForFunction(() => [...document.querySelectorAll(".bowl-score-tile")].every((tile) => tile.getAttribute("data-settled") === "true"), undefined, { timeout: 10_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

// The Survivor logos are drawn from large originals scaled to about 28 px. On Linux CI, the browser very
// occasionally settles on a slightly different downscale of them (about 550 pixels in one band, the same run to
// run on the same code), so their pictures are masked: each logo's position and size are still checked, only the
// artwork inside the box is not.
for (const scenario of Object.keys(SCENARIOS)) {
  for (const { theme, label, width } of shots({ crowded: CROWDED.has(scenario), night: NIGHT.has(scenario) })) {
    test(`Standings ${scenario} ${theme} at ${label}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signIn(page, theme);
      await serve(page, scenario);
      await settle(page);
      await expect(page).toHaveScreenshot(`standings-${scenario}-${theme}-${label}.png`, { fullPage: true, mask: [page.locator(".survivor-standings-scroll img")] });
      if (scenario === "commissioner" || scenario === "commissioner-playoff") {
        // The back of the pad: the Season Snapshot.
        await page.getByRole("button", { name: "Show the Season Snapshot" }).click();
        await holdStill(page);
        await expect(page).toHaveScreenshot(`standings-${scenario}-${theme}-flipped-${label}.png`, { fullPage: true, mask: [page.locator(".survivor-standings-scroll img")] });
        if (scenario === "commissioner-playoff") {
          // The other half: the regular season, with its 6 Wk / All range.
          await page.getByRole("button", { name: "Season", exact: true }).click();
          await holdStill(page);
          await expect(page).toHaveScreenshot(`standings-${scenario}-${theme}-flipped-regular-${label}.png`, { fullPage: true, mask: [page.locator(".survivor-standings-scroll img")] });
        }
      }
    });
  }
}

// The 6 Wk window needs more than six weeks to scroll, so this state serves a fourteen-week season: late enough that the
// axis fits the weeks in view and starts above zero. The position rail lies
// in the strip above the axis's numbered top line, in the pad's own colors; the screenshot guards both. Headless Chromium hides scroll bars
// everywhere else, so this is the one place the browser is launched with them drawn: a scroll bar returning would show.
for (const { theme, label, width } of shots({ night: true })) {
  test(`Season Snapshot 6 Wk ${theme} at ${label}`, async ({ baseURL }) => {
    const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
    try {
      const page = await (await browser.newContext({ baseURL })).newPage();
      await page.setViewportSize({ width, height: 900 });
      await signIn(page, theme);
      await serve(page, "commissioner-playoff");
      await page.route("**/api/season-snapshot**", (route) => route.fulfill({ json: seasonSnapshotResponse("commissioner-playoff", 14) }));
      await settle(page);
      await page.getByRole("button", { name: "Show the Season Snapshot" }).click();
      await page.getByRole("button", { name: "Season", exact: true }).click();
      await page.getByRole("group", { name: "Weeks shown" }).getByRole("button", { name: "6 Wk" }).click();
      await holdStill(page);
      // Nothing of the plot sits beneath a scroll bar: the browser's own is hidden and the page's rail takes its place.
      const plot = page.locator(".season-snapshot-plot-scroll");
      expect(await plot.evaluate((element) => (element as HTMLElement).offsetHeight - element.clientHeight), "no scroll bar eats into the plot").toBe(0);
      expect(await plot.evaluate((element) => element.scrollHeight - element.clientHeight), "the week numbers are all inside the plot").toBeLessThanOrEqual(0);
      await expect(page.locator(".season-snapshot-chart")).toHaveScreenshot(`standings-commissioner-playoff-${theme}-flipped-sixweek-${label}.png`);
    } finally {
      await browser.close();
    }
  });
}

// The Season Snapshot's player key with the whole pool, eleven names: the rows come out even (six and five across on a wide screen, four, four and
// three on a phone), never a full line with only a couple left over.
for (const label of ["phone-390", "desktop-1280"] as const) {
  test(`Season Snapshot key with eleven players at ${label}`, async ({ page }) => {
    await page.setViewportSize({ width: WIDTHS[label], height: 900 });
    await signIn(page, "day");
    await serve(page, "commissioner-playoff");
    const eleven = withElevenPlayers(homeResponse("commissioner-playoff"), seasonSnapshotResponse("commissioner-playoff", 14));
    await page.route("**/api/home**", (route) => route.fulfill({ json: eleven.home }));
    await page.route("**/api/season-snapshot**", (route) => route.fulfill({ json: eleven.snapshot }));
    await settle(page);
    await page.getByRole("button", { name: "Show the Season Snapshot" }).click();
    await page.getByRole("button", { name: "Season", exact: true }).click();
    await holdStill(page);
    await expect(page.locator(".season-snapshot-key-row")).toHaveCount(11);
    await expect(page.locator(".season-snapshot-layout")).toHaveScreenshot(`standings-commissioner-playoff-day-flipped-eleven-players-${label}.png`);
  });
}

// Wild Card weekend before Saturday's games end: no playoff game day is final yet. The Snapshot opens on Playoffs like any other time and shows every player as a dot at
// their starting total, with the first game day (SAT, under the round's name) waiting on the bottom axis, and no lines and no note.
for (const label of ["phone-390", "desktop-1280"] as const) {
  test(`Season Snapshot on Wild Card weekend at ${label}`, async ({ page }) => {
    await page.setViewportSize({ width: WIDTHS[label], height: 900 });
    await signIn(page, "day");
    await serve(page, "commissioner-playoff");
    await page.route("**/api/season-snapshot**", (route) => route.fulfill({ json: seasonSnapshotResponse("commissioner-playoff", 5, 0) }));
    await settle(page);
    await page.getByRole("button", { name: "Show the Season Snapshot" }).click();
    const half = page.getByRole("group", { name: "Season half shown" });
    await expect(half.getByRole("button", { name: "Playoffs" })).toHaveAttribute("aria-pressed", "true");
    const dots = page.locator(".season-snapshot-start circle");
    await expect(dots.first()).toBeAttached();
    await expect(dots, "one dot for every player on the chart").toHaveCount(await page.locator(".season-snapshot-key-row[aria-pressed=true]").count());
    await expect(page.locator(".season-snapshot-ribbon:not(.season-snapshot-start)"), "no lines yet").toHaveCount(0);
    await expect(page.getByText(/fills in/i)).toHaveCount(0);
    expect(await page.locator(".season-snapshot-plot-track svg text").allTextContents(), "the first game day waits on the axis under its round").toEqual(["SAT", "WILD", "CARD"]);
    await holdStill(page);
    await expect(page.locator(".season-snapshot-layout")).toHaveScreenshot(`standings-commissioner-playoff-day-flipped-wild-card-weekend-${label}.png`);
    // Season is still one press away, and has its lines but no starting dots.
    await half.getByRole("button", { name: "Season", exact: true }).click();
    await expect(page.locator(".season-snapshot-ribbon").first()).toBeAttached();
    await expect(page.locator(".season-snapshot-start")).toHaveCount(0);
  });
}

// The whole postseason charted a game day at a time: seven days (Wild Card Sat, Sun, Mon; Divisional Sat, Sun; Conference Championships Sun;
// Super Bowl Sun), each round with more than one day showing its weekdays under its lines and each round's name once under its days. No two words overlap or leave the chart,
// even on a narrow phone where a day has under a seventh of the width, and a one-line name sits centered between the lines of the others.
for (const label of ["phone-360", "phone-390", "desktop-1280"] as const) {
  test(`Season Snapshot playoffs with all seven game days at ${label}`, async ({ page }) => {
    await page.setViewportSize({ width: WIDTHS[label], height: 900 });
    await signIn(page, "day");
    await serve(page, "commissioner-playoff");
    await page.route("**/api/season-snapshot**", (route) => route.fulfill({ json: seasonSnapshotResponse("commissioner-playoff", 5, 7) }));
    await settle(page);
    await page.getByRole("button", { name: "Show the Season Snapshot" }).click();
    const words = page.locator(".season-snapshot-plot-track svg text");
    await expect(page.locator(".season-snapshot-ribbon").first()).toBeAttached();
    await expect(page.locator(".season-snapshot-start"), "once a day is final the starting dots are gone and the lines start from their points").toHaveCount(0);
    await holdStill(page);
    const texts = await words.allTextContents();
    expect(texts.slice(0, 5), "a weekday under each game day's line, but none for a round that is only one day").toEqual(["SAT", "SUN", "MON", "SAT", "SUN"]);
    expect(texts.slice(5).join(" "), "each round named once, in full").toBe("WILD CARD DIVISIONAL CONF CHAMP SUPER BOWL");
    // Words never overlap or leave the chart.
    const boxes = await words.evaluateAll((elements) => elements.map((element) => { const box = element.getBoundingClientRect(); return { left: box.left, right: box.right, top: box.top, bottom: box.bottom }; }));
    const chart = await page.locator(".season-snapshot-plot-scroll").boundingBox();
    for (const [index, box] of boxes.entries()) {
      expect(box.left, `word ${index} stays inside the chart on the left`).toBeGreaterThanOrEqual(chart!.x);
      expect(box.right, `word ${index} stays inside the chart on the right`).toBeLessThanOrEqual(chart!.x + chart!.width + 0.5);
      for (const other of boxes.slice(index + 1)) {
        const apart = box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top;
        expect(apart, `words ${index} and ${boxes.indexOf(other)} do not overlap`).toBe(true);
      }
    }
    // The Super Bowl is two lines (SUPER over BOWL) at every width; a name on one line is centered on the middle of those two.
    const middle = (box: { top: number; bottom: number }) => (box.top + box.bottom) / 2;
    const block = (boxes.at(-2)!.top + boxes.at(-1)!.bottom) / 2;
    for (const [index, text] of texts.entries()) {
      if (["WILD CARD", "DIVISIONAL", "CONF CHAMP"].includes(text)) expect(Math.abs(middle(boxes[index]) - block), `${text} is centered on the lines of the other names`).toBeLessThanOrEqual(1);
    }
    if (texts.includes("CHAMP")) expect(Math.abs((boxes[texts.indexOf("CONF")].top + boxes[texts.indexOf("CHAMP")].bottom) / 2 - block), "CONF over CHAMP sits level with SUPER over BOWL").toBeLessThanOrEqual(1);
    await expect(page.locator(".season-snapshot-chart")).toHaveScreenshot(`standings-commissioner-playoff-day-flipped-all-seven-days-${label}.png`);
  });
}

test("once Survivor has a champion, even the champion's ticket owes only the two Pick'em selections", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page, "day");
  await serve(page, "regular-complete-champion");
  await page.goto("/");
  const ticket = page.locator(".my-ticket");
  await expect(ticket).toBeVisible({ timeout: 30000 });
  await expect(ticket.locator(".my-ticket-completion")).toContainText("/2 SELECTIONS MADE");
  await expect(ticket.getByText("SURVIVOR WINNER")).toHaveCount(0);
});

test("the account menu opens from your name, and Sign out asks before signing out", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page, "day");
  await serve(page, "regular-in");
  await page.goto("/");
  await page.locator(".pickem-scoreboard-ledger").waitFor({ timeout: 30000 });
  await page.locator(".account-menu-button:visible").click();
  await expect(page.getByRole("menuitem", { name: "Notifications" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByText("Sign out?", { exact: true })).toBeVisible();
  await page.getByRole("menuitem", { name: "Cancel" }).click();
  await expect(page.getByText("Sign out?", { exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
});

// The flip button is in the same physical spot on both faces of the Pick'em Pad, so it can be tapped back and forth without moving a
// thumb, and the other toggles on the back sit out to its left.
for (const scenario of ["commissioner", "commissioner-playoff"]) {
  for (const width of [360, 390, 700, 900, 1280]) {
    test(`Standings ${scenario} flip button stays put at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signIn(page, "day");
      await serve(page, scenario);
      await settle(page);
      const spots = () => page.evaluate(() => {
        const showing = (element: Element) => element.getBoundingClientRect().width > 0 && getComputedStyle(element).visibility !== "hidden";
        const button = document.querySelector(".pad-flip-button")!.getBoundingClientRect();
        const toggles = [...document.querySelectorAll(".season-snapshot-range")].filter(showing).map((element) => element.getBoundingClientRect().right);
        return { x: button.left, y: button.top + window.scrollY, toggles };
      });
      const front = await spots();
      await page.getByRole("button", { name: "Show the Season Snapshot" }).click();
      await holdStill(page);
      const back = await spots();
      expect(Math.abs(back.x - front.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(back.y - front.y)).toBeLessThanOrEqual(1);
      expect(back.toggles.length).toBeGreaterThan(0);
      for (const right of back.toggles) expect(right).toBeLessThan(back.x);
    });
  }
}

// Standings reads the Bowl Card's data alongside its own when this device showed the card last time (one request either way): the
// card no longer waits for the main read to finish before starting its own.
for (const returning of [false, true]) {
  test(`Standings starts the Bowl Card's read ${returning ? "alongside the main read on a returning visit" : "after the main read on a first visit"}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await signIn(page, "day");
    if (returning) await page.addInitScript(() => window.localStorage.setItem("pickem-bowl-card-shown", "1"));
    await serve(page, "regular-in");
    const started: Record<string, number> = {};
    const bowlReads: number[] = [];
    const t0 = Date.now();
    await page.route("**/api/home**", async (route) => { started.home ??= Date.now() - t0; await new Promise((resolve) => setTimeout(resolve, 600)); await route.fallback(); });
    await page.route("**/api/bowl-pool**", async (route) => { if (route.request().method() === "GET") { bowlReads.push(Date.now() - t0); started.bowl ??= Date.now() - t0; } await route.fallback(); });
    await page.goto("/");
    await page.locator(".pickem-scoreboard-ledger").waitFor({ timeout: 30_000 });
    await expect.poll(() => bowlReads.length, { message: "one Bowl Card read, early or not", timeout: 10_000 }).toBe(1);
    const gap = started.bowl - started.home;
    if (returning) expect(gap).toBeLessThan(300);
    else expect(gap).toBeGreaterThanOrEqual(500);
  });
}

// The flip boards are not interactive (owner, 2026-11-22): a tap on a landed Bowl Card tile does nothing, and it stays exactly as it was.
test("a tapped Bowl Card tile does not flip again", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "bowl-results");
  await settle(page);
  const tile = page.locator(".bowl-standings-player-row .bowl-score-tile").first();
  await tile.scrollIntoViewIfNeeded();
  const before = await tile.evaluate((element) => element.outerHTML);
  await expect(tile.getByRole("button")).toHaveCount(0);
  await tile.click();
  await expect(tile).toHaveAttribute("data-settled", "true");
  expect(await tile.evaluate((element) => element.outerHTML)).toBe(before);
});

// A Bowl pick shows to everyone from its game's kickoff (owner, 2026-12-15): the team while the game is on, and once it is graded the
// same team in green for a win or red for a loss, the viewer's own row too (a screen reader hears "won" or "lost").
test("the Bowl Card shows picks from kickoff and colours them once graded", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "bowl-final-pending");
  await settle(page);
  const row = (name: string) => page.locator(".bowl-standings-player-row").filter({ hasText: name });
  await expect(row("Gary").locator(".bowl-cell-pick")).toHaveText(["BUFF"]);
  await expect(row("Connor").locator(".bowl-cell-pick")).toHaveText(["TROY"]);
  await expect(row("Gary").locator(".bowl-cell-loss")).toHaveText(["TOL, lost"]);
  await expect(row("Connor").locator(".bowl-cell-win")).toHaveText(["TOL, won"]);
  await expect(row("Tyler").locator(".bowl-cell-win")).toHaveText(["TOL, won"]);
  await expect(row("Tyler").locator(".bowl-cell-pick").first()).toHaveText("TROY");
  await expect(page.locator(".bowl-standings-player-row").getByText(/^[WL]$/)).toHaveCount(0);
});

// Owner, 2026-12-16: the Bowl Card opens with the last bowl that has ended directly beside the held player columns. Three bowls are final
// here, so the third starts the card; with only the first final (the second still on), the first.
for (const [scenario, start] of [["bowl-results", 2], ["bowl-final-pending", 0]] as const) {
  test(`the Bowl Card opens at the last bowl that has ended (${scenario})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await signIn(page, "day");
    await serve(page, scenario);
    await settle(page);
    const card = page.locator(".bowl-standings-scroll").first();
    await expect.poll(() => card.evaluate((node, index) => {
      const column = node.querySelector<HTMLElement>(`[data-bowl-game-index="${index}"]`);
      const held = Number.parseFloat(getComputedStyle(node).scrollPaddingLeft) || 0;
      return column ? Math.round(column.getBoundingClientRect().left - node.getBoundingClientRect().left - held) : null;
    }, start)).toBe(0);
  });
}

test("with reduced motion a Bowl Card tile stays still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "bowl-results");
  await settle(page);
  await expect(page.locator(".bowl-standings-player-row .bowl-score-tile").first()).toHaveAttribute("data-settled", "true");
  await expect(page.locator(".bowl-score-flip")).toHaveCount(0);
});

// The W/L stamp sits on the line without stretching it: a graded ticket is exactly as tall as the same ticket before its results.
for (const scenario of ["regular-in", "playoff-wildcard"]) {
  test(`the ticket keeps its height when results come in (${scenario})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await signIn(page, "day");
    const graded = homeResponse(scenario);
    const ungraded = JSON.parse(JSON.stringify(graded));
    for (const row of ungraded.rows) for (const pick of row.picks) pick.resultMark = "";
    for (const row of ungraded.survivorRows ?? []) if (row.pick) row.pick.resultMark = "";
    let home = ungraded;
    await page.route("**/api/**", (route) => route.fulfill({ status: 204, body: "" }));
    await page.route("**/api/home**", (route) => route.fulfill({ json: home }));
    await page.route("**/api/profile**", (route) => route.fulfill({ json: { firstName: "Tyler", isCommissioner: false, showPoolChat: false } }));
    await page.route("**/api/season-snapshot**", (route) => route.fulfill({ json: seasonSnapshotResponse(scenario) }));
    await page.route("https://placeholder.invalid/**", (route) => route.abort());
    await page.goto("/");
    const ticket = page.locator(".my-ticket");
    await expect(ticket).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);
    await expect(ticket.locator(".my-ticket-result")).toHaveCount(0);
    const before = (await ticket.boundingBox())!.height;
    home = graded;
    await page.reload();
    await expect(ticket.locator(".my-ticket-result").first()).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);
    expect((await ticket.boundingBox())!.height).toBeCloseTo(before, 0);
  });
}

test("the ticket's section headings are plain headings, not links", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page, "day");
  await serve(page, "regular-in");
  await settle(page);
  const ticket = page.locator(".my-ticket");
  await expect(ticket.locator(".my-ticket-section-link").first()).toBeVisible();
  await expect(ticket.getByRole("link")).toHaveCount(0);
});

test("with more than one season the Standings offer a season list: a past season shows that season's data, and a reload is this season again", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "day");
  const asked: string[] = [];
  const home = homeResponse("regular-in");
  await page.route("**/api/**", (route) => route.fulfill({ status: 204, body: "" }));
  await page.route("**/api/home**", (route) => {
    const season = new URL(route.request().url()).searchParams.get("season");
    asked.push(season ?? "current");
    return route.fulfill({ json: { ...home, seasons: [2026, 2025], seasonYear: season ? Number(season) : 2026, rows: season ? home.rows.map((row: Record<string, unknown>) => ({ ...row, wins: 1 })) : home.rows } });
  });
  await page.route("**/api/profile**", (route) => route.fulfill({ json: { firstName: "Tyler", isCommissioner: false, showPoolChat: false } }));
  await page.route("**/api/bowl-pool**", (route) => { asked.push(`bowl:${new URL(route.request().url()).searchParams.get("season") ?? "current"}`); return route.fulfill({ json: bowlResponse(undefined) }); });
  await page.route("**/api/season-snapshot**", (route) => route.fulfill({ json: seasonSnapshotResponse("regular-in") }));
  await page.clock.install({ time: new Date(home.serverTime) });
  await page.goto("/");
  const season = page.getByRole("combobox", { name: "Season" });
  await expect(season).toHaveValue("2026", { timeout: 30_000 });
  await season.selectOption("2025");
  await expect.poll(() => asked).toContain("2025");
  await expect.poll(() => asked).toContain("bowl:2025");
  await page.reload();
  await expect(page.getByRole("combobox", { name: "Season" })).toHaveValue("2026", { timeout: 30_000 });
});

test("with one season there is no season list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "day");
  await serve(page, "regular-in");
  await page.goto("/");
  await expect(page.locator(".my-ticket, .season-closed-banner, .pickem-scoreboard-ledger").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("combobox", { name: "Season" })).toHaveCount(0);
});
