# Email, phone notifications, and the Home Screen app

Read before changing email plans, reminders and reveals, phone (Web Push) notifications, or the Add to Home Screen help.

## Email plans and delivery

- Players choose one of three email plans: **Essentials**, **Regular**, or
  **Full Card**. Each remains individually adjustable in Notifications; existing
  choices are never changed just because the plan labels evolve. Regular includes
  the daily playoff recap; Full Card additionally includes every playoff kickoff
  reveal. A playoff recap is delivered to anyone who selected weekly recaps or
  the legacy dedicated playoff-recap choice, so custom weekly plans do not miss
  the round summary.
- Final gameday lines use one explicit choice: every gameday, Sundays only, or
  none. Selection reminders use three independent choices: Sunday 11:00 AM,
  Sunday 3:00 PM, and the combined Sunday 6:00 PM/Monday 5:00 PM primetime set.
  All times are Eastern, and a reminder sends only while that player can still
  make a needed selection.
- Those plans are operational schedules, not just presets. The reminder worker
  queues each promised occurrence from the live NFL schedule, safely replaces
  unsent occurrences after a flex or cancellation, and preserves sent wording
  plus the exact source-game receipt.
- Public-pick emails are scoped to their exact kickoff window and are intentionally
  suppressed when nobody selected a represented game. Playoff reveals normally
  become one message per game because playoff kickoff times rarely match; games
  combine only when their kickoff timestamps match. Each playoff receipt shows
  every player eligible for that matchup, including an explicit no-pick loss, but
  never repeats picks from an earlier kickoff or exposes a later one.
- Regular-season Sunday and featured-window reveal images also carry a Survivor
  section, in the same image under the Pick'em table: each Survivor pick on a
  game in that window that has already kicked off, with W or L once graded.
  Picks on later games stay private. Playoff reveals have no Survivor section.
- Wednesday Slate and Tuesday recap subjects include the scoring-period name.
  Playoff reveal subjects include the round, matchup, and represented Eastern
  game date; playoff recap subjects include the completed round and game date.
  Daily playoff recaps identify eliminations, and the final recap explicitly
  crowns the Pick'em champion or co-champions. After Survivor concludes, weekly recaps automatically use
  Pick'em-only wording; the championship-week recap still memorializes the
  Survivor champion.
- Email artwork is pre-rendered by the reminder worker and served from the
  public `email-artwork` Supabase Storage bucket. Reminder manifests make
  retries reuse the same assets; the Vercel image route remains for older sent
  messages and as a fallback when static storage is unavailable.
- Multiple valid pool emails may be delivered on one day when the live schedule
  and the player's choices call for them. Every occurrence retains an immutable
  source-game snapshot, and the unique reminder/player delivery receipt plus
  uncertain-retry guard prevent duplicate copies without suppressing a different
  valid message.

## Phone notifications

- Phone notifications (Web Push) are a second delivery path beside email, for the pool added to a phone's Home Screen. A player turns them on from
  the Notifications page ("Notifications on this phone": the phone asks permission, subscribes with the pool's own key, and the server saves the
  subscription in `push_subscriptions`); the same page sends a test and turns them off. An iPhone browser tab cannot receive them (only the app
  added to the Home Screen can), and the page says so. The signing key pair (VAPID) is made by the server the first time it is needed and kept in
  `push_vapid_keys` (one row, service role only), so nothing is configured in Vercel; the service worker is `public/sw.js` (notifications and
  the icon badge only, no fetch handler, so nothing is cached). Subscriptions must be on a known push service (Apple, Google, Mozilla, Microsoft),
  at most ten devices a player, and a device the push service reports gone (404 or 410) is deleted. Every player sees the section (an iPhone browser tab is told to add the app to the Home Screen first).
  Inside the Home Screen app a signed-in player whose notifications are not on yet also gets a one-tap banner under the header ("Get pool reminders on
  this phone", Turn on), so adding the app and turning notifications on needs no hunting: one tap asks the phone and saves it, through the same
  `turnOnPhoneNotifications` as the Notifications page. Not on the sign-in or Notifications pages, never once on or blocked, and Not now keeps it away 14
  days (`notificationsBannerVisible`, `src/lib/phone-push.js`).
  On Android and Chromebooks the one-tap Install does both: once the browser's install goes through, the phone is asked for notifications straight
  away and saved (`turnOnAfterInstall`; only when signed in and never asked before). If that does not happen, the in-app banner asks on first open.

## Add to Home Screen

- Add to Home Screen (`src/components/add-to-home-screen.tsx`, rules in `src/lib/home-screen.js`) helps every player put the pool on a phone's Home Screen,
  where it opens like an app and can receive notifications. A slim banner under the header of every page shows on any phone that is not running the
  Home Screen app, with the steps for that phone and browser one tap away ("Show me how"): Safari on an iPhone (Share, Add to Home Screen, leave Open as
  Web App on, Add, sign in with your PIN: the app keeps its own sign-in), Chrome, Edge or Firefox on an iPhone (their own Share button; they can add web
  apps since iOS 16.4), a link opened inside another app's window such as Facebook, Instagram, Gmail or the Google app (open it in Safari or Chrome first,
  with Copy link), the Android menus of Chrome, Samsung Internet and Firefox, and Chrome on a Chromebook (installed, it opens in its own window from
  the launcher). When the browser (Android, Chromebook) offers its own install (`beforeinstallprompt`,
  kept from the moment the page loads; Chrome waits for a tap and 30 seconds on the site) the button becomes one-tap Install. Its ✕ ("Not now", the only
  way to close it; opening the steps replaces "Show me how" rather than adding a Hide) hides the banner 14 days (a note in the phone's own storage). It never shows on a computer or in the installed app, nor on an Android
  phone known to have the app: Chrome answers that itself (`getInstalledRelatedApps`, from `related_applications` in the manifest, which also notices the
  app being removed), and in other browsers a note left when the app was last opened counts (the app and the browser share storage on Android; an iPhone's
  Safari cannot see its Home Screen app, so there the ✕ is the answer). The Notifications page carries the same help as a card for everyone, always. The
  manifest (`src/app/manifest.ts`) states `id: "/"`, the identity browsers already computed for earlier installs. Nothing records who has installed it.
- In the clubhouse (owner, 2026-12-05, option C1) the slim banner does not show. Instead, on the same devices (`getTheAppOffered`), a small gold dot sits
  before the player's name and "Get the app" is first in the name menu; it opens the Get the app pop-up (`#app`,
  `src/components/clubhouse/get-the-app.tsx`): the same steps for that phone and browser, one numbered card a tap, each with a plain drawing of what
  the phone shows and the button to tap ringed in gold. There is no "Not now": the dot and the item simply go once the app is on the device. On a
  computer neither shows, and the pop-up (if opened by its address) says the app is for phones.
