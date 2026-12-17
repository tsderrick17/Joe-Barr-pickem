# Production smoke, backups and restore

Read when a backup or the weekly smoke check fails, or before any recovery.

## Routine production smoke

The **Weekly production smoke summary** is scheduled Mondays at 14:30 UTC
(7:30 AM Pacific daylight time, 6:30 AM Pacific standard time) and can also
be dispatched manually from GitHub Actions. It checks the
canonical site plus the public availability, automation, worker, backup, and
Bowl Pool health contracts. A failure means the corresponding contract needs
investigation; it does not authorize manual scoring, reminder, or schedule
work. The post-deployment smoke gate remains the faster release check.

When two pull requests are merged within a minute of each other, Vercel can
build the first and never start a build for the second (it happened with the
trophy pictures and pull-to-refresh: the site served the first for hours). After
a quick pair of merges, confirm the newest commit has a `Vercel` status and a
Production deployment (`gh api repos/<owner>/<repo>/deployments`); if it does
not, merge one small commit to `main` to trigger the build.

## Backup and retention

The daily GitHub Action **Encrypted database backup** creates an encrypted
export every morning, aimed at 09:17 UTC (5:17 AM Eastern during daylight time, 4:17 AM
during standard time), after the night's late games are graded, so a bad day
loses at most a day of picks. GitHub starts scheduled runs hours late and sometimes
skips one, so it is tried four times a day (09:17, 15:17, 21:17, 03:17 UTC); a try
exports only when the newest backup is 20 hours old or more (2026-12-16). Every
export is the artifact `pickem-production-backup`; /api/health/backup judges the
newest one's age (up to two days), and any failed try is unhealthy at once. Monday's export is retained for 90 days (GitHub's
maximum for a public repository) and the other days' for 30, so the newest month
is daily and the three months before it weekly (Supabase Free keeps no backups
of its own). Until 2026-11-04 it ran weekly. One export is a single
encrypted file (`production-backup.tar.enc`) holding four parts: `roles.sql`
(custom roles), `schema.sql` (tables, functions, triggers, policies),
`auth-schema.sql` (the structure of Supabase's `auth` schema) and `data.sql`
(every row of the public tables, plus players' sign-in accounts from `auth`
without the short-lived sessions and tokens, so a restore keeps every player's
PIN working). Until 2026-10-31 it
held the schema only, so there was nothing to restore.

The workflow proves each export before keeping it: it decrypts it, restores it
into a disposable database, then `scripts/backup-verify.mjs` counts the rows of
every table in the export and in the restored copy and fails if any table came
back with a different count or if a table that must have rows (players,
seasons, games, scoring periods, teams, picks, sign-in accounts, Survivor
entries and picks, and the Bowl Pool's seasons, games, teams, entries and
picks) has none. It then compares the tables kept for good with the previous
backup's counts (the small `pickem-backup-row-counts` file, kept 90 days):
one holding under three quarters of its earlier rows, or none, fails the run
in its last step, after this backup is saved, so `/api/health/backup` reports
it and the watchdog tells the Commissioner. No earlier counts: the comparison
is skipped.
Not backed up: Vault secrets (the cron secret; re-create them from where they
are stored), Supabase Storage files, and the sessions players re-create by
signing in.

Before enabling it, add one GitHub repository secret:

- `BACKUP_ENCRYPTION_KEY` — a unique, long passphrase stored somewhere safe
  outside GitHub.

The existing `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, and
`SUPABASE_PROJECT_ID` secrets are reused. To test, open GitHub **Actions** →
**Encrypted database backup** → **Run workflow**. Do not download or decrypt a
backup unless recovery is genuinely required.

### Restore runbook

Only for genuine recovery; never restore over production first.

1. Download the newest `pickem-production-backup` artifact (before 2026-12-16,
   `pickem-production-backup-<run id>`) from GitHub Actions → **Encrypted database
   backup**, from the newest run that exported (a try with a fresh backup has no
   artifact), and unzip it.
2. Decrypt and unpack (the passphrase is `BACKUP_ENCRYPTION_KEY`, kept outside
   GitHub):
   `openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -in production-backup.tar.enc -pass env:BACKUP_ENCRYPTION_KEY | tar -xf -`
3. Create a new empty Supabase project (or use the isolated test project).
   Restore in this order with `psql` as the database owner: `roles.sql`
   (role errors for roles that already exist are fine), `auth-schema.sql`
   (on a project that already has an older `auth` schema, drop it first),
   `schema.sql`, then `data.sql` run with
   `--command "set session_replication_role = replica;"` before `--file` so
   triggers and foreign keys do not fire while rows load.
4. Check it: the row counts of players, picks, games and seasons against the
   workflow log of the run that made the backup (it prints every table's count).
5. Re-create what the backup does not hold: the Vault secrets and cron secret
   (the migrations create the schedules), the Vercel environment variables if
   the project changed, then run Launch Preflight.
6. Players keep their PINs (sign-in accounts are restored; the PIN pepper in
   Vercel must be unchanged). Point production at the new project only after
   an isolated rehearsal passes.

Retention policy: scoring, official picks, locks, seasons, championships, final
save receipts, and email receipts are never automatically deleted. A weekly
database-local guardrail removes only `sync_runs` and resolved
watchdog/schedule-review operational records after 180 days, and pg_cron's own
run log (`cron.job_run_details`, about 2,200 rows a day, which had grown to
113 MB) after 7 days. Postgres reuses the freed space at once; the reported
database size drops only after a one-off `vacuum full cron.job_run_details;` in
the Supabase SQL editor. At the certified
August 1 turnover, earlier pre-kickoff pick-save snapshots that a later save
replaced and redundant preliminary spread snapshots are removed; the final
snapshot and every official competition record remain. It never calls a
provider or needs an app secret. The Commissioner Connected systems section
includes a read-only per-table size breakdown for review.
