# Accounts, keys, free limits and read load

Read before adding a secret or a provider, or when a free limit or the app's read load is the question.

## Secrets and keys inventory

Where each secret lives, what stops without it, and which check notices. Values are
never written here, in a pull request, in a log or in a chat. "Expires" says whether
the secret lapses by itself; where it does, the date is set in that service's
dashboard when the secret is made, so look there (the app cannot read it).

| Secret | Lives in | Expires | What breaks | What notices |
| --- | --- | --- | --- | --- |
| `CRON_SECRET` | Vercel (all environments) **and** the Supabase Vault `cron_secret`; the two must match | No; change both together | Every automation route answers 401, so scores, lines, reminders and the watchdog stop | Launch preflight "Cron authorization" (compares Vercel with Vault); the automation heartbeat monitor goes red |
| `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`) | Vercel | No, unless rotated in Supabase | Every server route and worker | `/api/health`, UptimeRobot, Sentry |
| `PLAYER_AUTH_PEPPER` (32+ characters) | Vercel (all environments) | No; never rotate casually (see the Commissioner runbook, "Verify protected player credentials") | PIN sign-in is unavailable | Launch preflight "Player sign-in credential" |
| `ODDS_API_KEY` | Vercel | Set by the provider's plan; credits renew monthly | NFL lines and the score fallback; Bowl lines | Launch preflight "NFL odds provider" (zero-credit check, tried three times a few seconds apart before it fails; the watchdog re-runs a failed daily check after 15 minutes); the `score-polling-paused` watchdog alert when automatic score checks are paused for the month's credits |
| `CFBD_API_KEY` | Vercel (Production) | No (free CollegeFootballData.com key; the free tier allows 1,000 calls a month, a bowl season uses about 300 at most for scores, plus at most 8 a day for early lines and only while ESPN lacks a line) | Nothing stops: without it the Bowl Pool's second score source is off and ESPN's finals are saved alone, as before, and a bowl ESPN has no line for waits for ESPN's | Commissioner → Bowl Pool readiness: "Score backup not set up" (warning), "refused its key" (problem), or in the details "The score backup answers (N of last season's postseason games final)" |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | Vercel | Set when the key is made in Brevo | All pool email; the Commissioner's watchdog email (the phone alert still goes) | Launch preflight "Brevo delivery account"; a "watchdog alert email could not be sent" warning on the Automation tab. Whether the sender's domain is **Authenticated** in Brevo is only visible in Brevo itself |
| `GITHUB_USAGE_TOKEN` | Vercel | Set when the token is made in GitHub | Nothing player-facing: the backup health check and usage panel fall back to anonymous reads | The usage panel shows "unavailable" |
| `SENTRY_USAGE_TOKEN`, `UPTIMEROBOT_READ_ONLY_API_KEY` | Vercel | Set when made | Only the Commissioner's account-capacity panel | The panel shows that service as unavailable |
| `BACKUP_ENCRYPTION_KEY` | GitHub repository secret **and** a safe place outside GitHub | No | Backups still run but cannot be decrypted if the passphrase is lost | Nothing, until a restore is attempted: keep a second copy outside GitHub |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID` | GitHub repository secrets | Set when the token is made in Supabase | Production migrations and the daily backup | The backup health monitor turns red within two days; the Supabase migrations workflow fails |
| `PICKEM_TEST_*` (isolated database URL and keys) | GitHub `isolated-test` environment | The isolated project pauses after a week without traffic (the weekly keep-alive prevents that) | The `database-lifecycle` check and the weekly rehearsal | The `database-lifecycle` check fails; Supabase emails about a paused project |

Not secrets, so they are not rotated: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
`NEXT_PUBLIC_SENTRY_DSN` (public by design; never put a token in a `NEXT_PUBLIC_*` variable), the optional
`NFL_FULL_SCHEDULE_URL` override (default: nflverse) and `BOWL_POOL_ODDS_API_ENABLED` (a switch).

## Phone notification keys

Web Push is signed with one key pair (VAPID) that the server makes the first time anyone turns phone notifications on, and keeps in
`public.push_vapid_keys` (one row; only the service role can read it). Nothing is set in Vercel. Never copy the private key into source, logs
or a chat. To rotate the pair, delete that row: the next request makes a new one, but every phone's subscription was made against the old
public key, so each player must turn notifications off and on again on their phone. Do not rotate without a reason.

A phone the push service reports gone (HTTP 404 or 410) is removed from `push_subscriptions` the next time anything is sent to it; a temporary
failure leaves it in place.

## Running unattended for years

The yearly cycle runs on its own: on August 1 (Eastern) the score worker creates
the new season from last year's scoring-period template; each day in August and
September the bootstrap loads a complete, structurally validated schedule from nflverse; the
first run after the prior season is certified does the annual cleanup and opens
Survivor for every active player; the Bowl Pool season row is created by its own
dispatcher. Championships and season completion are recorded by database
triggers when the last period completes.

Kept forever: seasons, scoring periods, games, official lines, every graded
Pick'em and Survivor selection, championships, Bowl Pool records, email and push
delivery receipts, the final pre-kickoff save for each pick, every pick change
(`ats_pick_changes`, `survivor_pick_changes`: each game's team before and after), the last spread per
game, and one turnover receipt per year. Removed: superseded pre-kickoff save
snapshots and preliminary spreads (at turnover), score backoffs, expired leases
and provider circuit state, PIN attempts after 24 hours, PIN incidents after 180
days, and sync runs, resolved alerts, and resolved schedule reviews after 180
days. The prune runs once a week, counted from the last prune the watchdog recorded (not from the day of the week, so a
missed run is made up on the next one). At this pool's size that is a few megabytes a year, far
inside the free database and storage limits.

Scheduled GitHub workflows (daily backup, smoke summary, rehearsals) are kept
enabled by **Keep scheduled workflows enabled**, because GitHub switches off
scheduled workflows in a public repository after 60 days without a commit. The
backup health check reads the public run list anonymously if its GitHub token
expires. The isolated test database (a free Supabase project that pauses after a week
without traffic) is kept awake by **Isolated project keep-alive**, a weekly `select 1`;
if it ever pauses, Supabase's email for that project is the sign, and the Isolated
database check turns red until it is restored from the Supabase dashboard.

Survivor always ends with a champion (co-champions for a same-week finish or
several survivors), so the annual turnover never stalls on it. A longer NFL
season is read from the schedule feed and its extra weeks are added before the
playoffs automatically.

Still needs a person, and alerts the commissioner by email when it does:

- **Provider plans and accounts.** Scores and spreads use The Odds API free tier;
  email uses Brevo; hosting uses Vercel Hobby and Supabase Free. A plan change or
  a lapsed account stops the affected job and raises the matching watchdog or
  uptime alert.
- **Runtime support.** The deployed app keeps running, but new deployments need a
  Node.js version that Vercel still supports (Node 22 reaches end of life in
  April 2027).

## App read load

The Commissioner grading dashboard (Game day) polls once per minute during live games, open
attention items, or the 15 minutes around kickoff; otherwise it polls every 15
minutes. The Standings page asks again every five minutes and the pool chat every
three. Hidden tabs never poll. On return the Standings refresh if the last load was
more than 30 seconds ago (at once while its error is showing) and the grading dashboard
refreshes at once. Browser tests pin every cadence with a fake clock
(`test/visual/polling.visual.spec.ts`).

A first load of the Standings or the Slate that fails (iPhone Safari cuts off or
suspends a request when a tab is backgrounded; a cold start can run long) is tried
once more by itself, 1.5 seconds later, before "taking too long to load" is shown;
the Slate's first request has the Standings' 15-second limit.

The Trophy Room's data is built once a minute and shared by every page open.

The Standings' and the Slate's first data read starts before the page's code has
arrived: a small inline script in `<head>` (`src/lib/early-read.js`) reads the
signed-in session and starts exactly the request the page will make, and the page
takes that answer instead of asking again (one request either way; anything
unusual falls back to the page's own request). The loading football's picture is
fetched once the page has started (`FootballWarmup`), not preloaded from `<head>`
where it competed with the page's code on a slow connection.
`node scripts/measure-board-vitals.mjs` measures the Slate's load, layout shift and
tap response on an emulated slow phone (see `docs/RESPONSE_COST_BASELINE.md`).

The functions run in Vercel's Portland region (`pdx1`, set in `vercel.json`), next
to the Supabase database (West US, Oregon). A player request makes 8 to 16
database calls, partly one after another; from Vercel's default Washington DC
region each call crossed the country (about 65 ms). Keep the two in the same
region if either ever moves.

Fluid Active CPU is modelled in `src/lib/vercel-usage-estimate.js` and calibrated
to Vercel's meter (Hobby limit 4 hours a month): over 4 hours on 2026-10-02, 3 h 16 m
on 2026-10-19 and 2 h 55 m on 2026-10-23, with 11 active players. After a large change
in player activity, read Vercel's Usage page and recalibrate
`PLAYER_SECONDS_PER_ACTIVE_DAY`. The Home standings route
does not run Survivor enrollment or elimination maintenance. Whole-season pick
queries paginate past PostgREST's 1,000-row cap, and activity timestamps are
best-effort and throttled to one write per player per 15 minutes per warm app
instance. Chat and settings reads do not write activity.
