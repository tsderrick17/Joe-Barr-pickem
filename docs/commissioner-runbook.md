# Commissioner recovery and release runbook

## Off-season

After the Super Bowl is graded players see a read-only record with no ticket (it comes back on August 1), and the automatic workers go idle until August 1. Every Commissioner tool stays available. Nothing needs doing; the new season opens by itself on August 1.

## Control-center overview

A malformed Pick'em or Bowl Pool save is rejected with a client error before
the save path reaches game lookups or writes. For a reported failed save,
refresh the player's saved card before retrying: a lost response does not prove
the original save failed. An omitted Survivor field leaves that pick unchanged;
an explicit clear is a separate request. Do not change a player's selection
directly in production to work around a rejected request.

For a Pick'em save access error, 401 means the session must be renewed; 403
means the verified player identity is missing or inactive; 503 means an auth
or profile dependency is temporarily unavailable. A 503 is not evidence that
the player lost access. The response's `code` identifies the failing boundary;
do not resubmit an uncertain save until the saved card has been read back.

If Standings reports an unsupported Survivor entry status, treat it as a
database/application contract mismatch. Check the current migration and entry
record in a safe read; do not relabel the state in the browser or edit a
player's history to make the page render.

The Season Snapshot is the reverse of the Pick'em Pad on Standings, opened by
its flip button. Commissioners can inspect it at any time; players receive
the same button and data once every Week 6 Pick'em pick has settled, and from
then on. The regular-season chart starts
everyone at zero. It adds the active week for everyone together only when no
Pick'em pick is pending and each active player has a full card or every game
has kicked off. The playoff view carries forward regular-season totals. The
key follows current standings; select a player to hide or show a ribbon, or
use **Show all** to restore the full field. Touching shaded ribbons make tied
paths distinguishable without moving anyone off their actual win total. The
chart loads only while visible and follows the normal standings refresh.

If the Season Snapshot alone fails to load, inspect its API status before
asking a player to sign in again. A 401 means the request token is absent or
invalid; 403 means a verified pool identity is missing, inactive, or lacks
the needed role. A 503 with
`auth_unavailable` or `profile_unavailable` means a temporary dependency
failure, so retry the read after service recovers. A 500 with
`auth_not_configured` requires checking the deployment's Supabase variables.
This is a pilot contract for this read route, not yet a guarantee for every
player route. Do not change player records or issue a new PIN to work around
an outage.

The Commissioner area opens on **the Wheel** (`/admin`): ten spokes in four groups, each a page with its own
address. Every week: **Game day**, **Health**, **Messages** (emails, phone messages and the Email image studio), **Players**. The season: **Bowl Pool**,
**Season**. The numbers: **Pool stats**, **Odds credits**, **Free limits**. And the **Workshop**, a showroom of every
custom piece on shelves. Each ring's colour says how that page stands (green all good, amber look soon, red needs
you now, grey nothing to report) and amber or red always carries a count or "!". The red hub in the middle counts what
needs you; tap it for the list, each line with a **Go** to the page that fixes it. (The Handbook is retired; the pool's
constitution is the clubhouse's rule book.)

On a page, the dial along the bottom moves between pages: drag it and let go to open the page in the middle, slide up
off it before letting go to cancel, or tap a neighbour. On a computer the arrow buttons and the keyboard's arrow keys
turn it one page. **Wheel** (bottom left) goes home; the browser's Back button works too.

Start at **Game day**. The live operations map is the first place to check schedule, selections, line locks, scoring,
recap readiness, and week/round handoff; select a stage for the exact hold and next safe action. Below it are the game
pipeline, the key counts, what is up next, then **Fix something** (postponements, no contests, last-resort finals) and
**Checks and manual runs**, always in view. **Health** holds automation, the watchdog, alerts, player sign-in and the
activity log. Use the specialist tools only after the map identifies a need.

A **"Bowl Pool game passed its line lock with no line"** alert means ESPN never posted a spread for that bowl. Open
**Bowl Pool → Lines to set**, pick the favorite, enter the spread and **Set line** before kickoff; the alert clears on
the next watchdog run.

A card under **Bowl Pool → Fix a bowl** means ESPN moved a bowl's kickoff or replaced a team that was already set; the card
names the bowl and shows old and new. Check it looks right, then **Mark reviewed**. Teams filling in after the bowl
announcements make no card.

A **free-limit warning** (email and phone, "[Pick'em free limits]") means one account is at or past 80% of its free
allowance; it comes at most once a month per account. Open **Free limits** to see what is using it. Nothing paid is
ever turned on: ease the use (for odds credits the score checking already slows by itself from 450 used), or wait for
the allowance to reset at the start of its period.

A **Week 1 readiness** note (email and phone, "[Pick'em Week 1 readiness]") comes a week before Week 1's first line
lock. "Ready for Week 1" needs nothing. A line marked **!** needs fixing; open **Season** for the full checklist. If
anything was marked, the note comes once more the day before the lock. The one check it cannot do is a real player
signing in and saving a pick: ask one player to do that before the first kickoff.

Use this page only after the [SOP index](SOP_INDEX.md) identifies an abnormal
condition. Scheduled automation is the normal operator. Recovery controls must
retain the same authentication, execution lease, provider allowance,
gameweek-pin, audit, and atomicity protections.

## Release gate

### Application-only change

1. Finish the intended changes on one named release branch. Run
   `npm run test:all`, `npm run lint`, and `npm run build` before the final
   commit. Keep other work in a separate checkout.
2. Run `npm run release:fetch`, update the release branch from current `main`
   if needed, and run `npm run release:check`. The check confirms the GitHub
   account, a credential-free repository URL, a clean branch, and current
   `main`. `npm run release:push -- --dry-run` verifies the upload path without
   starting CI.
3. Run `npm run release:push` once, then open one pull request. Wait for
   application, Vercel, and relevant database checks. The isolated browser
   check must pass for player/session work; it uses only `isolated-test`.
4. Merge only green work and wait for **Production smoke gate** after Vercel
   reports the live deployment. Smoke-test the changed player or Commissioner
   path when the release is user-visible.

The release helper reads the existing GitHub CLI login and passes a temporary
authorization header to Git. It never saves a token in the repository URL or
Git config. On Windows it uses Git's OpenSSL backend for this operation, which
avoids the Schannel credential failure seen on this machine. If the check says
GitHub is unreachable in Codex, grant network access and retry before starting
another device login. If GitHub actually returns HTTP 401, run
`gh auth login --hostname github.com --git-protocol https --web`; the code can
be approved at `https://github.com/login/device` on a phone. Press Enter in
the waiting CLI after approval so it saves the result.

A newer push to the same pull request cancels its older application run. The
main-branch quality run still executes after merge: current branch protection
requires the isolated database check but does not require application quality
and permits administrator bypass. Do not remove that main-branch check until
the corresponding branch protections are strengthened.

### Database change

1. Add a new timestamped migration under `supabase/migrations/`. Never edit or
   replay an applied migration or the historical numbered SQL files.
2. Apply and test it against the confirmed `isolated-test` database.
3. Run the production migration workflow in dry-run mode and review the exact
   plan.
4. Apply through the guarded workflow, then run **Commissioner → Launch
   preflight** before deploying application code that depends on it.

A successful application build never proves that a required production
function, trigger, schedule, Vault secret, or provider setting exists.

## Missing or late final score

1. Wait until the normal two-hour-fifty-minute post-kickoff eligibility window.
2. Open **Commissioner → Final Score Check** and run it once.
3. Read the result and most recent check receipt.
4. If the provider has not finalized the game, let the measured retry/backoff
   continue. Do not repeatedly spend provider credits.
5. A missing official line leaves the affected pick pending and blocks unsafe
   week completion.

## Provider down or account lapsed for more than three days

The NFL score provider (The Odds API) reaches back three days. If a game is still
not final after that, the automatic path can no longer fetch its score. The
watchdog's "final overdue" alert fires six hours after the expected end, long
before this point; use this section only when the provider has stayed unavailable
(an outage, an exhausted or lapsed plan) past the three days.

1. Fix the cause first if you can (renew the plan, check **Health**),
   then run **Final Score Check** once. A game inside the window is still fetched
   automatically.
2. For each game still not final more than three days after kickoff, look up the
   official final score yourself on NFL.com or ESPN.
3. Open **Game day → Fix something → Game Exceptions → Enter a verified final · last
   resort**. Choose the game, type both scores, write where you checked them
   (for example "NFL.com box score"), and press **Save verified final**. The
   block appears only when such a game exists.
4. Confirm the question. The game is finalized through the same atomic grading
   as the automatic path (ATS, Survivor, playoff rules), and an audit entry
   (`final_score_entered_manually`, with your note) is written in the same step.
5. Confirm standings and week state before allowing handoff.

The form refuses a game that is not yet three days past kickoff, a game that
already has a final (a wrong final goes through the audited correction below), and
a postponed, cancelled, or no-contest game. There is no ESPN fallback by design
(owner decision D5, 2026-10-31): a typed, verified, audited final is the only
last resort.

## NFL schedule change waiting on you

**Game day → Schedule changes** appears only when the NFL schedule changed a game the pool never changes by itself: a new time after its line
locked, a move to another week, or different teams. Each card says what changed in plain words.

1. Check it yourself (NFL.com schedule).
2. If the pool's game is right, tap **Keep as is**: the game stays as saved, it is recorded, and the same schedule change never asks again
   (a different change will).
3. If the change is real, make it with **Fix a game** (postponed game, move to its new week). The card closes by itself once the schedule
   and the saved game agree.

## Provider score disagrees with the saved final

When ESPN changes a final the pool already graded, you get a **[Pick'em score correction]** email and push, and
**Game day → Score corrections** shows the game with old vs new and every pick it would change.

1. Check the final yourself (NFL.com or the ESPN box score).
2. Tap **Apply** to change it: every pick on the game is regraded through the audited correction and players get
   a scoring-correction note in the chat. Or tap **Keep as is**: the saved score stands and the same ESPN score
   never asks again. Nothing changes until you tap.
3. If the saved score changed since the card appeared, Apply is refused: refresh and check again.
4. Confirm standings, receipts, and week state before allowing handoff.

A disagreement found another way (for example **Final Score Reconciliation**, which is read-only) that ESPN does
not show goes to the developer, who runs `correct_final_game_score_atomically` once for the game.

Never overwrite the original audit event or type an estimated score.

## Kickoff moved or schedule changed

- Let canonical schedule reconciliation apply an unlocked timing-only change.
- The game remains pinned to its original scoring period and NFL gameweek,
  even if it crosses a calendar-week boundary.
- A locked, settled, re-paired, omitted, or cross-period change is quarantined
  for review. Do not force it through or delete the saved game.
- Use preview/import only as a diagnosed recovery after the automatic path
  validates a complete schedule.

## Postponed, cancelled, or no-contest game

1. Verify the league status.
2. Record it through **Commissioner → Game Exceptions**.
3. Confirm pending ATS and Survivor selections become audited voids and remain
   replaceable only while a legal future game exists.
4. A disruption never advances Survivor and is not graded as a loss. If no
   legal replacement remains, it does not eliminate the entry.
5. Once a cancelled or no-contest status is recorded and the picks are void,
   the disruption is settled and does not hold the automatic week handoff. A
   postponed game does hold it: the week stays open, and the Operations map
   flags it for review, until the game is played or you record it as cancelled
   or no contest.

## Official line did not lock

1. Check **Health** and its one watchdog incident.
2. Run **Check official spread locks** once.
3. Preserve any line that already locked. Never substitute a later market line
   after the deadline.
4. A preliminary line no more than 24 hours old may be used automatically.
   Older or unverified lines remain preliminary; let the affected pick remain
   pending until Commissioner review provides a trustworthy official line.

## Reminder, reveal, or recap is late

### Review email images before delivery

Open **Commissioner → Email → Email image studio**. Choose the email type,
review the generated PNGs at Phone or Desktop width, and use the download
links to inspect an image at full resolution. Change the subject or message,
select **Refresh preview**, then **Save email changes**. Saving is disabled
until the current draft has rendered.

**View email images** on a queued or sent card uses that message's saved
snapshot when available. If upcoming results are not ready, the preview is
explicitly marked as fictional sample data; it is not approval of results.
Previewing never sends an email or freezes delivery data. Standard wording
changes apply to future messages. Already sent messages keep their source
snapshot and rendered artwork; do not expect an editor change to restyle them.
Competitive corrections belong in Grading, not the image editor.

### Delivery diagnosis

1. Open **Commissioner → Reminders** and inspect the scheduled item and receipt.
2. Distinguish `suppressed` from `failed`: an empty reveal window is intentional.
3. For a Tuesday recap, confirm the source week is fully trustworthy first.
4. Use the private Commissioner test only for configuration diagnosis. Do not
   recreate the automatic timetable with one-off messages.

Players control delivery choices under **Notifications**. Commissioner wording
changes apply to future messages; dynamic week/date context remains automatic.
During playoffs, Regular receives the daily final recap and Full Card also
receives each kickoff reveal. Several valid messages can therefore arrive on
one day; investigate only missing, failed, or duplicate receipts.

## Account controls or sign-in disappear

1. Refresh once and confirm the latest production deployment is ready.
2. A valid saved session should show the player name, **Notifications**, **Sign
   out**, and **Commissioner** for the commissioner.
3. An expired session should return to PIN sign-in. Sign in once and confirm the
   browser remembers the renewed session.
4. If pool data remains visible but controls vanish, inspect `/api/profile` and
   the shared session path. Do not add broad player-table policies as a UI fix.

### Verify protected player credentials

After the credential-hardening release, the production bulk operation completed
successfully for all 11 player accounts. The control remains under
**Commissioner → Health → Player sign-ins** for an intentional pepper
rotation: create a stable, random `PLAYER_AUTH_PEPPER` of at least 32
characters in every Vercel environment, then run the audited operation while a
Commissioner session is still valid. It preserves every four-digit player PIN,
replaces the underlying Auth passwords, and records only aggregate counts.
Never reuse, log, or commit the pepper. Do not rotate the pepper without
immediately rerunning the operation and verifying a normal PIN sign-in.

## Backup recovery

Use a backup only for genuine disaster recovery, not an ordinary late score.
Pause writes, preserve the current audit evidence, and restore into an isolated
project first. Verify the restored application before considering any
production recovery. Detailed retention and backup behavior lives in
[operations/backups-and-smoke.md](operations/backups-and-smoke.md).

## Grading control center

The Commissioner Desk's **Today** tab (game pipeline and key counts) is the operational view for live
settlement. It shows the active scoring period, game-by-game state, pending
Pick'em and Survivor grades, score-sync freshness, provider allowance, and a
prioritized attention queue. Use the queue as the starting point when a final
score is late, a grade remains pending, a kickoff has passed without a live or
final state, or a line is missing after lock.

The dashboard is read-only and refreshes every minute during live games, open
attention items, or a kickoff within 15 minutes; otherwise it refreshes every
five minutes while visible. An unavailable numeric measurement shows a dash
without hiding the rest of the Commissioner panel. It does
not replace the guarded recovery controls on Game day. For a game in
`Needs review`, verify the provider result and use Final Score Check or Final
Score Reconciliation according to the normal runbook. Do not type an estimated
score or repeatedly poll a failing provider.

Its selected-period game/line reads reuse one game result rather than making
an extra ID-only lookup. This is a request-count optimization, not a reason to
change the refresh cadence or an assurance of lower Vercel CPU. See the
[measurement note](history/GRADING_READ_OPTIMIZATION.md) before comparing costs.

The **Recent operational history** list is the durable audit trail for the
current view. It is useful for answering whether a final score was accepted,
whether grading ran, and when the underlying record changed; it is not a
replacement for the immutable player-facing receipt or the full audit log.

The **Participant impact** and **Notification readiness** cards are context,
not controls: they summarize graded outcomes, Survivor status, and queued or
completed messages. Use Messages for delivery receipts and the guarded
game-day controls for any correction.

The **Release readiness** cards provide the next milestone without changing
the schedule: loaded games, official-line coverage, next kickoff, and next
line lock. A partial line count is expected before the slate is fully locked;
only a missing line after its deadline should enter the attention queue.

The **Provider efficiency** card is a decision aid, not a dynamic polling
switch. It compares score-check credits per settled game with settlement
latency by exact kickoff slate, and retains the 15-day game-weighted moving
average for credits per game. Missing or ambiguous attribution is shown as a
gap, not a zero.

Use the **Period** selector to inspect a completed or upcoming scoring period
without changing the player-facing default week. Historical views are
read-only and retain the same attention, audit, and readiness rules.

The **Worker activity** table is a quick liveness check for score and line-lock
invocations. A failed row should be investigated through Health and
the watchdog before any manual retry; a missing row means there is no recent
worker receipt to trust.

The **Period comparison** card compares average settlement time with the prior
scoring period when enough settled games exist. It is a trend signal only; it
does not alter polling cadence or the safe settlement rules.

Use **Game inspector** for the evidence behind a status: score, finalization
time, Pick'em grades, and Survivor grades. **Copy snapshot** creates a small
text handoff for a support note or incident log; it does not expose picks or
change any pool record.

The **Incident posture** card shows both open and recently resolved watchdog
signals. Treat an open item as the current source of truth; resolved items are
there for context when reviewing whether a retry actually recovered the system.

### Score polling cadence

The fixed retry ladder below is the only score-polling policy. There is no polling simulator or suggested plan, and nothing here changes the cadence.

The live cadence: the first NFL score check is eligible 175 minutes after official kickoff for both regular-season and playoff games, the worker is invoked every 5 minutes, and unfinished games follow seven 5-minute windows, two 10-minute windows, three 20-minute windows, then emergency windows of 60, 120 and 240 minutes. After the last window the game is not checked automatically again: the overdue alert (6 hours after kickoff) tells you, and the sync-scores button still works. That is the Normal schedule, in force until 450 of the month's 500 credits are used. After that the worker switches to a Lean or Minimal schedule (fewer, later checks) so the rest of the month lasts, and pauses only if what is left would not cover the official lines; the Odds credits page shows which schedule is in force and why, and the sync-scores button always works (2 credits a tap). Recent score polls list eligible games, completed finals found, newly finalized games, and credits consumed. The finals chart (Odds credits → How fast finals arrive) shows the percentage of newly finalized games captured by each polling window, each bar as wide as its window, with the later windows as one count below it; it counts only checks made on the Normal schedule (not the lighter low-credit ones), so it starts empty after a schedule change. Each game is counted once at the window that first records it as final.

Provider cost plots credits per settled game as a 15-day and a 30-day moving
average (one point per exact kickoff slate; each average covers the games in the
last 15 or 30 Eastern calendar dates). It counts only slates from Monday,
November 2, 2026 on, when score checks moved to a 5-minute rhythm, so the
averages measure the current polling and are not weighed down by games from the
old schedule; the chart fills in as games settle after that date. Settlement latency and the per-slate
credits line are no longer drawn.
Historical receipts have no slate IDs: non-overlapping polling windows are
estimated, while overlapping windows remain unplotted. A gap is not a zero.
Use hover, touch, or the Explore slider for exact values, and View chart data
for the accessible table.

Current-month credit usage starts on the first UTC day and ends today. Switch
between Month to date and Daily spend. Tracked request costs include charged
failures and clearly identify older estimated costs. The summary shows actual
tracked credits, a schedule-based month-end forecast, and average credits per
elapsed regular-season Sunday. The provider's used/remaining figures are one
separate quota snapshot, not a fabricated reconciliation of local run records.
All charts refresh with the dashboard and retain selections.
