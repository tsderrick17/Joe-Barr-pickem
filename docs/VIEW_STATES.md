# View states and their screenshots

Every view the app renders, every state it can be in, and the test that would
fail if that state changed by even one pixel. **A new state or a new view ships
with its fixture scenario and screenshots in the same pull request, and a row in
its area's file (listed below).** Only the Linux screenshots (`-linux`, recorded and checked in CI; see "Refreshing
baselines" below) are committed. Local runs use personal, untracked baselines.

Widths and themes follow one rule, `test/visual/coverage.ts` (owner, 2026-11-21): every state by day on a phone (390) and a desktop (1280);
by night on a phone only, for the states that carry the most styles; the narrow phone (360) and tablet (700) (the Slate also 900) only for each page's most crowded states. A Lab try-out that went live is retired from the Lab; the clubhouse tests cover it. Fixed sample data,
fictional names, a frozen clock, and every `/api/*` call answered from fixtures.

## Where each view's states are

Each area has its own file; add a new state's row to the file for its area (or a new file, linked here).

| File | Views |
| --- | --- |
| [player-pages.md](view-states/player-pages.md) | Slate, Standings, Pool chat, Bowl picks, Account pages |
| [commissioner.md](view-states/commissioner.md) | Commissioner area, Trophy Room turntable |
| [clubhouse.md](view-states/clubhouse.md) | The clubhouse, Playoff dress rehearsal |
| [workshop-lab.md](view-states/workshop-lab.md) | Workshop Lab |
| [app-and-email.md](view-states/app-and-email.md) | The app on a phone: haptics and Add to Home Screen, Email images, Pull down to refresh, Behaviour checks with no pictures |

## Refreshing baselines after an intended change

1. Locally, first record baselines from `main` (`npm run test:visual -- -u`, ignored by git),
   apply the change, rerun without `-u`, and look at the diff images in `test-results/`.
   Email artwork (its Windows PNGs stay committed): `EMAIL_BASELINE_UPDATE=1 npm test -- --test-name-pattern="email artwork baseline"`.
2. Record Linux: `gh workflow run visual-baselines.yml --ref <branch>`. It records the `*-linux.png` files and
   `test/email-artwork-baselines/linux/`, commits them to the branch itself and starts the branch's checks again; pull
   (`git pull`) before the next local commit. With `-f commit=false` it only uploads the `linux-baselines` artifact, to
   download (`gh run download <id> -n linux-baselines`) and commit by hand. It never commits to `main`.
3. After removing or renaming screenshot tests, run it with `-f prune=true`: it records every picture afresh and leaves out any no test
   uses, and the commit removes every picture the run did not record.
4. Never re-record to make an unexpected diff go away.
