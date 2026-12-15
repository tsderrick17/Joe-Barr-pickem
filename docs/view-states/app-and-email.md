# View states: The phone app, email images and behaviour checks

Part of [View states and their screenshots](../VIEW_STATES.md): the rules for widths, themes and refreshing
baselines are there. Every state here has its fixture scenario, its screenshots and a row in this file.

## The app on a phone: haptics and Add to Home Screen

| View | States |
| --- | --- |
| Haptics where players tap (no screenshots: nothing visible changes); behavior tests: the Notifications page has no switch to turn vibration off on any device, its choices buzz on Android and carry the tick layer on an iPhone (tick boxes are the phone's own switch), a phone that turned the old switch off still buzzes and ticks, and the Slate gives its feels on Android (pick, take back, Submit, success, failed save), one tick per tap on an iPhone (the pick and the save still happen), and a wrong PIN warns | `haptics-rollout.visual.spec.ts` |
| "Add to Home Screen" for every player on a phone: the slim navy and gold banner under the header of every page (`iphone-safari` collapsed and with the steps open; steps open for `iphone-chrome`, `iphone-facebook` (sent to Safari, Copy link), `android-chrome` and `android-samsung`; `android-prompt` with one-tap Install; phone 360 and 390, plus the Safari steps at night) and the card on Notifications (`iphone-safari`, `iphone-chrome`, `iphone-facebook`, `android-prompt`, `android-chrome`, `android-installed` (a Chrome tab on a phone that has the app), `installed`; phone 360 and 390, plus Safari at night); on a Chromebook (desktop 1280) the banner and card with one-click Install and with the steps open. The browser is scripted as each phone and browser. Behavior tests: every phone and browser is recognised; a full Chromium finds the app installable (and proves it notices a page that is not); a computer sees neither; the installed app and a phone known to have it see no banner; Firefox on Android remembers the app was opened before, and Chrome's own answer wins; the banner still shows if Android never answers whether the app is installed; Show me how opens the steps and leaves the ✕ as the only button; Android turns from steps into one-tap Install when the browser offers it, asks once, and hides once installed; Copy link; Not now (14 days) survives a reload (`home-screen.visual.spec.ts`) | every page (banner), `/profile` (card) |

## Pull down to refresh (the app on a home screen) — `pull-to-refresh.visual.spec.ts`

Only runs when the page is opened from the home screen (the test marks the page as installed and counts haptic buzzes). The pull has two stages and the screenshots take the header at each: slack (a tenth of the way: the pole is drawn out leaning, the chain slack in humps on the turf), stretched (a quarter of the way: the chain pulled to its full length, taut and climbing about 2 degrees: its far end is ten yards back, far off the page, the pole still leaning; it gives one slight boing), dropping (three eighths: the pole's foot leads down, straightening), landed (halfway: the foot upright beside the spotted football with the dust puff, planted and still, no squash, bounce or swing; the distant down counter, larger now with six thick slats instead of twelve thin ones, still on 4). The field has alternate five-yard bands mowed darker, a darker far side, white yard lines, hash marks and a sideline at each edge; the red flag on the chain is a simple marker through the chain that hangs straight down from the middle of a link, counter halfway (three quarters: the counter's slats read 1, 4, 1, 4), and ready (the counter fully on 1, "Release to refresh", exactly one buzz). Behavior: letting go with the counter on 1 covers the page with the loading football and reloads; a short pull springs back without reloading; if the page never hears the finger lift, everything clears itself and nothing reloads.

## Email images — `test/email-artwork-baseline.test.mjs`

Every category × image kind × density from `emailArtworkSample` (weekly and
playoff recaps, Sunday early/late reveals with Survivor, featured and playoff
reveals, Slate, final lines, early lock, Bowl results and lines) is compared
pixel for pixel with `test/email-artwork-baselines/<platform>/`.
The same file holds every other check on the email images (content-fitted with a small bottom margin, 760 wide, palette PNGs
under 30 KB, recap and Survivor heights, a 40-player recap drawn whole, and the Pool Action row filter), so each sample
picture is drawn once.

## Behaviour checks with no pictures

These run in a real browser beside the screenshot tests (`test/visual/`) but compare no screenshots; they pin how a page behaves.

| What it checks | Test |
| --- | --- |
| The header does not move when the signed-in player's name arrives after the page: the brand stays put and the bar keeps its height | `header-shift.visual.spec.ts` |
| How often pages ask the server again: the home page every five minutes, the pool chat every three, the grading dashboard every minute while games are live and every fifteen when none are; never while the tab is hidden, once on return | `polling.visual.spec.ts` |
| Trophy frames, team logos and the loading football are kept for a day; pages, data and the service worker are never kept | `static-cache.visual.spec.ts` |
| A tapped link whose page data never arrives loads the page normally after a few seconds; a working link never reloads; going back first is not undone | `stuck-link.visual.spec.ts` |
