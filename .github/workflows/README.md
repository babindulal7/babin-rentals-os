# .github/workflows/

GitHub Actions for the repo. Eight workflows, grouped by purpose.

## Which ones are merge gates

CI is a merge gate by Babin's ruling of 9 Nov 2026 (R-9.9, see [`../../CLAUDE.md`](../../CLAUDE.md) and
[`../../PLAN.md`](../../PLAN.md)). The repo files cannot tell you which checks GitHub is **configured** to require:
that is branch-protection settings on GitHub, outside the repo. The only in-repo hint is in `ci.yml`,
which says the `verify` job name is kept "for compatibility with required checks". Always look at the
checks on the exact PR head before merging. The local gates in `PLAN.md` section 6.4 still run before every push.

## 1. Main CI (the gate)

| File | Runs on | What it does |
|---|---|---|
| `ci.yml` | PRs into `main`, pushes to `main` (skipped when a change touches only `.md` files, `docs/` or `.gitignore`), manual | Job `verify` ("typecheck · test · build"): on a PR runs the full ordered gate list on a self-hosted macOS ARM64 runner (typecheck, lint, tests, `check:pglite`, migration-planner self-tests, security and lifecycle checks, `lint:progress`, contrast, build, coverage). On a push to `main` that job is only a dependency-free smoke. Job `verify-mac` ("Mac · full CI (main)") runs the full list on pushes to `main`. Forked PRs are skipped. |

## 2. Optional or manual checks

| File | Runs on | What it does |
|---|---|---|
| `cloudflare-isolated-sites.yml` | PRs into `main` that touch site-build files; manual | Builds the client and staff sites separately to prove they stay separated. Does not deploy. Self-hosted macOS. |
| `mac-pr-verification.yml` | Manual only | Named "Windows PR smoke" (the file name is a legacy leftover). Dependency-free smoke on a self-hosted Windows runner. Its header says it does not replace the database, security, migration or coverage gates. |
| `e2e.yml` | Manual only | Playwright end-to-end run against staging on GitHub-hosted Windows and macOS. Needs staging secrets to be set in GitHub. |

## 3. Staging and disposable-database Playwright

Both run on GitHub-hosted Ubuntu and fire on pushes to a fixed list of branches named inside each file
(the 25 Nov 2026 launch-repair and integration branches), not on every branch.

| File | What it does |
|---|---|
| `playwright-cloud-smoke.yml` | Unauthenticated smoke tests against the staging project. |
| `playwright-disposable.yml` | Starts a throwaway local Supabase, applies the migrations, checks which views anonymous users can read against an allowlist, then runs the authenticated Playwright suite. Never touches a hosted project. |

## 4. One-off branch checks

Each only runs for a pull request between two specific branches, so they do nothing on ordinary PRs.
Both are on a self-hosted macOS runner.

| File | Fires when | What it does |
|---|---|---|
| `cancellation-finance-truthfulness.yml` | Head `fix/cancellation-finance-truthfulness-445` into `integration/combined-launch-candidate-20261125` | Three cancellation-modal and fee-tier test files under Vitest in mock mode. |
| `cancellation-ledger-matrix.yml` | Head `test/cancellation-settlement-matrix-445` into `fix/cancellation-finance-truthfulness-445` | `scripts/test-booking-financial-integrity.mjs`. |

## Runners

The self-hosted runners are the owner's machines. Setup is in
[`../../docs/ci/PARALLEL_RUNNERS_WINDOWS.md`](../../docs/ci/PARALLEL_RUNNERS_WINDOWS.md).
