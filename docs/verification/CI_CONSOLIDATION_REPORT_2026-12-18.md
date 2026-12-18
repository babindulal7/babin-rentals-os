# CI consolidation: before and after (Rental OS), and the state of the other two repositories, 18 Dec 2026

Policy: Babin's Mandatory Minimal CI Policy (`docs/DEVELOPMENT-WORKFLOW.md`, ruling R-1218.2). Every number below was read from the repository or the GitHub REST API on 18 Dec; the commands are in "Method". Rental OS is audited fully. Sticker Studio and UIUX Skin have their own sessions, so they were only read, not changed.

## 1. Rental OS: before and after

| | Before (`main` `9a06308fc`, 13 Dec) | After (`main` `3ec2553a5`, 18 Dec) |
|---|---|---|
| Workflow files | 9 | 10 (one dispatch-only file added: `windows-pg17-concurrency.yml`) |
| Files that start by themselves | 7 | **1** (`ci.yml`, pushes to `main`) |
| Jobs started by a push to `main` | 4 (`ci` x2, `playwright-cloud-smoke`, `playwright-disposable`) | **1** |
| Jobs started by a pull-request push | up to 7 (`ci`, two cancellation checks, Cloudflare site builds, `playwright-disposable`, `skin-integrated-browser` x2) | **0** (a branch gets CI by `gh workflow run ci.yml --ref <branch>`) |
| Unit-test passes in one `main` run | 4 (two jobs, each ran `npm run test` and `npm run test:coverage`) | **1** (`test:coverage` is the same suite with coverage) |
| Typecheck passes | 2 per job (`npm run build` runs `tsc` again) | 1 (the build step is `npx vite build`) |
| Node versions | 24 | 24 (a cached, verified Node 24) |
| Cancel a superseded run | yes | yes |
| Skip docs-only pushes | yes | yes (`**.md`, `docs/**`, `.gitignore`) |
| Time of one `main` run, wall clock from the run list | 5 to 9 min (8 at `9a06308fc`, 9 at `b2e7b75e9`, 5 at `506f49ecd`); one 30 min failure | 3 min 33 s to 5 min 24 s (5 manual runs on 18 Dec, all green; the longer ones waited for the runner) |
| Job time of one run (the steps only) | not measured | **3 min 26 s** at `3ec2553a5`; **3 min 56 s** at the integration head `c3e2ba392` (865 test files) |

Where the 3 min 56 s goes at `c3e2ba392` (from the job's steps): unit tests with coverage 99 s, security/RLS/lifecycle/server contracts 47 s, typecheck and lint 38 s, coverage upload 12 s, build 8 s, install 5 s, checkout 8 s, database migrations and planner 6 s, the rest 1 s or less.

Load, from the 300 newest Actions runs (13 to 18 Dec):

| Window | Runs | Run time (wall clock, summed) | Of which red |
|---|---|---|---|
| 13 to 17 Dec, before | 295 (93 green, 115 red, 15 cancelled, 71 skipped, 1 queued) | about 983 min | 115 (88 of them the disposable browser run, which GitHub refused: Actions budget $0, R-1218.1; 21 the old pull-request `ci`) |
| 18 Dec (UTC date), after | 5 (all manual) | about 23 min | 0 |

The "after" window is under a day long and manual only, so the two rows are not a like-for-like rate. The direction is the point: nothing starts by itself on a pull request any more.

What was removed as duplicate: the second `main` job; the second unit-test pass in each job; the repeated typecheck inside `npm run build`; every automatic pull-request workflow; the automatic push runs of the browser suites. What was kept: typecheck, lint, local API guards, unit tests with coverage, migrations from scratch on PGlite, planner selftests, financial integrity, security and RLS, lifecycle, server contracts, partial returns, progress and receipt gates, page shell, UI copy, contrast, fixture imports, production build. Nothing was deleted from the test suite.

## 2. Checks on the exact heads

- `Standard CI (typecheck, test, security, PGlite)` passed on `3ec2553a5` twice (manual runs, 3 min each) and on the integration head `c3e2ba392` (run 50267716856, 3 min 56 s, runner `BABIN-MAC-01`).
- `npm run gates` on this Windows PC runs the same 18 commands and passed 18 of 18 on tree `d845650e5` (17 min 49 s; this PC is much slower than the Mac and shares its load with other sessions).
- The next head, `06044335f` (docs, one workflow comment), **failed** in the unit tests: three tests in `src/lib/__tests__/ciWorkflowDocumentation.test.ts` pinned the old per-PR merge-gate wording that this change replaced. They were updated to the R-1218.2 wording and keep their history assertions. This is why a docs change still needs a CI run on its exact head. The result on the head after the fix is in the pull-request description; the first `ci.yml` run on `main` after the merge is the check of record.

## 3. Sticker Studio and UIUX Skin (read only)

| | Sticker Studio | UIUX Skin |
|---|---|---|
| Workflow files on the default branch | 4 (`ci`, `build-mac-app`, `build-windows-app`, `release-desktop`) | 1 (`skin-verify.yml`) |
| Standard CI | **1 job**, pushes to `main` and manual, cancel-in-progress, Mac runner label `sticker-standard-ci` | **1 job**, pushes and manual, path filter, cancel-in-progress, Windows runner label `skin-verify` |
| Installer and release builds | manual only | n/a |
| Policy document and agent instructions present | yes (`docs/DEVELOPMENT-WORKFLOW.md`, `AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`) | yes (same four) |
| Recent run times | 1 to 4 min | 17 to 239 min; several cancelled after 18 to 91 min |
| State of `main` | **red** at 08:07 UTC on 18 Dec: step "Run selective browser acceptance tests" failed after 3 min (the run before it, 07:27 UTC, passed in 2 min) | **red**: the newest `main` run failed in "Set up job" in 0 min on runner `skin-windows-01`; its PR runs failed after 17 to 143 min |

GitHub's workflow registry for Sticker Studio still lists three workflows that are no longer on the default branch (`pr64-format-diagnostics`, `sticker-merge-rehearsal`, `sticker-runner-readiness`); the files are gone, so this is cosmetic.

## 4. Remaining blockers

1. **Old required checks (Babin).** Branch protection cannot be read with this token (HTTP 403), so it is not measured whether `typecheck · test · build` or `Mac · full CI (main)` are still listed as required. `ci.yml` has no `pull_request` trigger, so a pull request can never report them. `docs/DEVELOPMENT-WORKFLOW.md` §4 says to retire old required checks only after the new workflow is proven; it is proven on three heads (above). Retiring them is a GitHub setting (Settings, Branches) and is Babin's action.
2. **The three-minute target.** Rental OS is at 3 min 26 s to 3 min 56 s. The unit tests with coverage are 99 s of it. Dropping the coverage upload (12 s) or running typecheck and lint beside the tests inside the one job would reach about three minutes without removing a gate. Not done: it is a change to the one job and worth its own run.
3. **Browser and Windows checks are manual only.** The disposable browser run and the Windows PG17 concurrency run no longer start by themselves, and nothing selects them by changed path yet (policy item 7). The Windows PG17 job cannot run today: no Rental OS runner was running on the Windows PC (it stayed queued on #661).
4. **Sticker Studio `main` is red** at the selective browser acceptance step (their session).
5. **UIUX Skin runs are far over three minutes and mostly red or cancelled**, and the newest `main` run failed before any step, which points to the Windows runner and not to the code (their session).
6. **Deployment is separate.** None of the 10 Rental OS workflows deploys. This policy does not authorize deployment, live data changes, release publication or spending.

## Method

- Workflow files, triggers and jobs: `git show 9a06308fc:.github/workflows/<file>` and `git show 3ec2553a5:.github/workflows/<file>`; the Windows path conversion was switched off with `MSYS_NO_PATHCONV=1`.
- Run times: `gh api repos/babindulal7/babin-rentals-os/actions/runs?per_page=100&page=1..3`, run time = `updated_at - run_started_at` (includes time waiting for the runner; this is not billed time, because the runners are self-hosted). Job and step times: `actions/runs/<id>/jobs`.
- The other two repositories: `gh api repos/babindulal7/<repo>/actions/workflows`, `.../contents/.github/workflows`, `.../actions/runs`, `.../actions/runs/<id>/jobs`. Nothing in them was changed.
