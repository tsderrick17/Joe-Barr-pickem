# Architecture, request boundaries and deployment

Read before changing a route, an API shape, who can see what, sign-in, or the release and deployment gates.

## System boundaries

- **Next.js/Vercel** serves the player pages, Commissioner tools, API routes,
  health endpoint, and manual recovery controls.
- **Supabase/Postgres** owns durable state, row-level security, integrity
  triggers, atomic mutations, audit logs, execution leases, and scheduled jobs.
  The privileged application client in `src/lib/supabase-admin.ts` is marked
  `server-only`, so an accidental import into a Client Component fails at
  build time rather than weakening the service-role boundary.
- **nflverse** supplies the canonical NFL regular-season structure and ongoing
  kickoff corrections. The importer validates the feed's season length instead
  of assuming a fixed game count.
- **Odds/final-score provider** supplies preliminary spreads, official-line
  inputs, and verified final scores.
- **ESPN** supplies Bowl Pool schedule, preliminary lines when available, and
  final scores. NCAAF Odds API calls are an explicitly enabled fallback.
- **CollegeFootballData.com** (free key `CFBD_API_KEY`) is the Bowl Pool's second
  score source: ESPN's final is saved only once it agrees.
- **Brevo** delivers reminders, reveals, recaps, and actionable watchdog email; the same watchdog alert also goes to the Commissioner's phone (Web Push), so either channel can fail alone.
- **GitHub Actions** runs application quality, database migration workflows,
  isolated lifecycle checks, encrypted backups, and monthly upgrade rehearsals.

### Where a response is shaped

The routes read rows and answer; deciding what a viewer may see lives in small
modules with no database access, each covered by tests with fictional rows:

- `src/lib/slate-shape.ts` shapes The Slate's games (lines, scores, results, and
  pickers, named only for games that have kicked off) and the player's Survivor state.
- `src/lib/home-shape.ts` shapes the Pick'em Pad's rows (a player's own pick is
  always visible to them, everyone else's only at kickoff).
- `src/lib/reveal-rows.ts` builds the rows of the pick-reveal email images (only
  picks on the revealed games, in the current period, from allowed players).
- `src/lib/api-contracts.ts` defines the viewer-safe Slate and Standings JSON
  shapes shared by each route and its page. Route responses must satisfy these
  types at build time; database rows are not exposed as API contracts. A new
  Survivor entry state must receive an explicit viewer rule before it can be
  serialized as a familiar state.

- `src/lib/slate-view.ts` holds the Slate page's selection rules and derived views (what a click does, the Survivor used-team rule, day grouping, Pool Action filtering, the receipt's list).

A change to who can see what belongs in one of these modules, with its test.

For a fictional-data CPU and JSON-size baseline of the two player response
shapers, see [response cost baseline](../RESPONSE_COST_BASELINE.md). It does not
measure database requests or end-to-end route time.

## Request boundaries

- **One authentication result.** Every protected route uses `authenticateActivePlayer`
  (directly, or through `commissionerAccess` and `profilePlayerAccess`): 401 for a
  missing or invalid session, 403 for an inactive player or a missing role, 503 for
  a sign-in or database outage (never reported as lost access), 500 for missing
  configuration, each with a stable `code`. No identity or permission is cached and
  only safe reads are retried. The session token is verified locally against the
  project's public ES256 signing key (signature and expiry; the key set is kept ten
  minutes per server instance) instead of a round trip to Supabase Auth on every
  request, so a signed-out session stays usable until its token expires (at most an
  hour); `players.active` is read on every request, so deactivation is immediate.
- **Bodies are validated before use.** Routes read JSON with `readJsonObject` and
  take fields through the parsers in `src/lib/request-bodies.ts`; a malformed, null,
  array or mistyped body is a 400 before any pool data is read or written.
- **Database types are generated and committed** (`src/lib/database.types.ts`, from
  the isolated database via `npm run db:types`). The isolated workflow checks that
  they still match the schema when a pull request touches migrations or the types.
  Status lists come from `src/lib/db-statuses.ts`, checked against the migrations'
  CHECK constraints.
- **Route cost budgets.** `test/route-cost-budgets.json` caps database requests, rows
  and bytes for `/api/home` and `/api/board`; see
  [RESPONSE_COST_BASELINE.md](../RESPONSE_COST_BASELINE.md).

## A page left open across a deploy

- A page left open across a deploy: every production build carries its own deployment id (`deploymentId` in `next.config.ts`: the first twelve characters of the commit, then a piece of Vercel's own `VERCEL_DEPLOYMENT_ID`, 32 characters at most; Vercel refuses an id it has seen, so a redeploy of the same commit after adding a secret needs its own), so a phone still showing an old build is told on its next tap and loads the page fresh instead of leaving its links dead. Under that, `src/components/stuck-link-guard.tsx` (in the layout) watches every link tap: if Next took the tap over and the page has not moved four seconds later (page data that never came back, a connection the phone put to sleep), it loads the link's page normally; a tap that worked, a page since left, or a back step is left alone.

## Environments and deployment

- **Production** contains the real league. Never seed it or run destructive
  tests against it.
- **isolated-test** contains disposable fixtures and mirrors migrations. The
  exact confirmation value `isolated` is required before integration work.
- Application changes pass tests, lint, build, GitHub quality checks, and a
  Vercel preview before merge.
- Release work uses one clean branch and one push after local verification.
  The release helper checks GitHub reachability before treating a saved login
  as expired, rejects credentials in the remote URL, and passes authorization
  to Git only for the command being run. New commits to one pull request cancel
  superseded application-quality runs. The post-merge main-branch quality run
  remains until branch protection requires that check and prevents bypass.
- Every human-authored pull request runs the real PIN/session/player flow
  against the confirmed isolated project, including account navigation, a
  transient profile-read failure, pick persistence, and Survivor replacement.
  Dependabot pull requests receive an explicit successful no-secret gate because
  GitHub intentionally withholds environment secrets from those events;
  Application quality still validates them without privileged credentials.
  Production is explicitly rejected by the browser-test harness.
- A successful Vercel production deployment starts an independent smoke gate.
  It retries the canonical site plus availability, automation, aggregate-worker,
  backup, and Bowl Pool contracts until all return HTTP 200 or the release is
  marked failed. Individual worker and settlement monitors remain separate
  UptimeRobot signals; they are not part of this smoke script.
- The public worker contract stays deliberately opaque, but its exact same
  due-work and heartbeat evaluation powers the Commissioner Automation Status
  card. A 503 can therefore be diagnosed there by responsibility (line locks,
  final scores, or reminders) without exposing operational timestamps publicly.
- Client error reporting discards only exact, confirmed browser-extension
  infrastructure noise; broad message classes are never suppressed. Player
  identity remains excluded from every Sentry event.
- Database changes are new timestamped migrations. The production migration
  workflow dry-runs before applying them; the isolated project receives them
  first for lifecycle-sensitive work.
- The current full-season certification fixture covers 18 regular weeks, four
  playoff rounds, and 285 games, plus schedule changes, disruptions, scoring,
  eligibility, privacy, Survivor, archives, and annual rollover. It deliberately
  tests the current format; production schedule validation is feed-driven.
- The scheduled Wednesday isolated workflow also rehearses one realistic live
  week: revised ATS and Survivor saves, final grading, historical retention,
  and an atomic next-week handoff. Its transaction is always rolled back.
- The monthly upgrade rehearsal updates dependencies only inside the isolated
  job, applies every migration, runs the lifecycle drill, lints, and builds. It
  never commits upgrades or deploys production. Its scheduled gate uses the
  canonical NFL calendar to choose the first available non-gameday each month,
  includes playoff dates, fails closed on missing in-season schedule coverage,
  and records one completion marker so it cannot repeat after success. A
  scheduled failure also waits until the following month; a manual run is the
  explicit retry mechanism.
