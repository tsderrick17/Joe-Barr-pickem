# Production operations

How the live pool is run, kept and recovered. The procedures are in the topic files under `docs/operations/`; read only the one
your task needs. For which procedure fits an alert or a situation, start at the [SOP index](SOP_INDEX.md); for the rules the
operations protect, see the [project reference](PROJECT_REFERENCE.md).

| File | Covers |
| --- | --- |
| [operations/backups-and-smoke.md](operations/backups-and-smoke.md) | the weekly production smoke, the daily encrypted backup, retention, the restore runbook |
| [operations/accounts-and-keys.md](operations/accounts-and-keys.md) | secrets and keys, phone notification keys, running unattended for years (free limits, renewals), the app's read load |
| [operations/score-checking.md](operations/score-checking.md) | the Odds API allowance and the low-balance score-checking schedules |
| [operations/season-and-playoffs.md](operations/season-and-playoffs.md) | the automatic season handoff, a forfeit made by mistake, the playoff race note, off-season mode |
| [operations/watchdog-and-releases.md](operations/watchdog-and-releases.md) | the quiet operations watchdog, critical schedules and launch preflight, release validation, the monthly and weekly rehearsals |
| [operations/bowl-pool.md](operations/bowl-pool.md) | Bowl Pool assurance, NFL and bowl logos every year, Bowl Pool emails |

A new operating procedure goes in the topic file it belongs to (or a new one, with a row above), not in this index.
