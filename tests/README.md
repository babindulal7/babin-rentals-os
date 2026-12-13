# tests

Real-browser tests, written for [Playwright](https://playwright.dev). These are not the unit
tests: those are Vitest files under [`../src/`](../src) (see
[`../src/__tests__/README.md`](../src/__tests__/README.md)).

Everything is in `tests/e2e/`. There is one shared safety rule: **a browser test never talks to
the production backend.** Each config refuses to start unless it points at an allowed target.

## Files

| File | Role |
|---|---|
| `smoke.spec.ts` | Login page renders, a protected route redirects to login, bad credentials show an error. Needs no accounts. |
| `auth.spec.ts` | Sign-in per role (Owner, Manager, Warehouse), then opens Operations and reloads, using `E2E_*_EMAIL` / `E2E_*_PASSWORD` variables. When `CI` is set, a missing account fails the run instead of silently skipping. |
| `whole-app-navigation.spec.ts` | Core navigation and recovery across the app. |
| `operations-popup-navigation.spec.ts` | Operations popup stage navigation, packing confirmation and duplicate-submit protection. |
| `expense-persistence.spec.ts` | Expenses persist and access control holds. |
| `rental-draft-persistence.spec.ts` | Durable rental draft persistence. |
| `payment-hold-acl.spec.ts` | The database-side hold on online payments. |
| `fixture.ts` | Shared `test` fixture. Blocks any request that is not the local app or the allowed backend, so a stray call to another host fails the test. |
| `staging-guard.mjs` | The check `playwright.config.ts` uses to refuse a non-staging backend or a secret key (the disposable config uses `scripts/local-api-guard.mjs` for its key instead). |
| `staging-guard.test.mjs` | Node test for the guard (`node --test tests/e2e/staging-guard.test.mjs`). |

The five specs from `whole-app-navigation.spec.ts` down to `payment-hold-acl.spec.ts` in the table
(everything except `smoke` and `auth`) skip themselves unless the disposable environment below is
active, because they need the throwaway database.

## Two configs

Both start their own Vite dev server on port 4179, run one worker, and run each spec on three
device profiles: desktop Chrome, iPad, and a Pixel 7. Reports go to `playwright-report/`
(git-ignored).

| | `playwright.config.ts` (default) | `playwright.disposable.config.ts` |
|---|---|---|
| Backend | The dedicated **staging** Supabase project | A throwaway local Supabase stack at `127.0.0.1:54321` |
| Guard | `staging-guard.mjs`: exact staging URL and a public key, never a secret key | Refuses to start unless `BABIN_E2E_DISPOSABLE=1`, the local URL, and a GitHub-hosted runner are all present |
| Needs | `BABIN_STAGING_SUPABASE_URL`, `BABIN_STAGING_ANON_KEY`, and optionally the `E2E_*` account variables, from an ignored `.env.staging.local` or the environment | Started by `scripts/run-disposable-playwright.mjs` in CI |
| Runs | Everything that does not skip itself; in practice `smoke.spec.ts` and `auth.spec.ts` | All specs, including the ones that skip elsewhere |
| Where | Your machine, and `.github/workflows/e2e.yml` and `playwright-cloud-smoke.yml` | `.github/workflows/playwright-disposable.yml` only |

### Running

```
npm run test:e2e                          # = playwright test, uses playwright.config.ts
npx playwright test tests/e2e/smoke.spec.ts
```

You will need the staging variables first. Variable names only are documented in the header of
`playwright.config.ts`; keep values in `.env.staging.local` (ignored) or CI secrets, and never
commit or print them.

The disposable config is not meant to be run by hand. It exits with an error outside the isolated
CI stack on purpose, because several of its specs write data and must never reach a hosted project.

For what has actually been run and passed, see [`../PROGRESS.md`](../PROGRESS.md) and
[`../docs/CURRENT_STATE.md`](../docs/CURRENT_STATE.md), not this file.
