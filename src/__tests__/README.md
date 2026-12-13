# src/__tests__

Tests that belong to no single module: they check how several parts of the app work together,
or what the database allows. A test about one component, action, engine or module lives next to
that code instead (see "Where tests live" below).

## What is here

| Path | What it is |
|---|---|
| `supabase-role-matrix.test.ts` | A security guard. It builds a throwaway in-memory Postgres (PGlite), loads `supabase/pglite-prelude.sql`, applies every file in `supabase/migrations/` in order, then checks what each role and a client account can and cannot read or write, including the money-visibility rules. It never touches a real project. |
| `e2e/` | Cross-feature scenario suites (16 files). Despite the name, these are **Vitest** tests, not browser tests. Some render real screens in jsdom with the auth, network, device and data layers mocked (shell route frames, list-page toolbars, tools that must refuse browser-local business operations). Others drive the lifecycle and money engines directly through a whole flow: draft to booked to packed to on rent to returned to closed, floor and scanner behaviour, cutover and pilot invariants, release-candidate readiness. |

If you want the real-browser suites, they are in [`../../tests/`](../../tests/README.md).

## Running

These run with the rest of the unit suite, which is configured in
[`../../vitest.config.ts`](../../vitest.config.ts) (it includes any `src/**/*.test.ts` or
`.test.tsx`).

```
npm test                                  # whole suite, via scripts/run-tests.mjs
npx vitest run src/__tests__              # only this folder
npx vitest run src/__tests__/e2e/floor-loop.test.tsx   # one file
```

`npm test` forces the mock data source so it is safe on a machine whose `.env.local` points at a
live project. The role-matrix test is a database-behaviour check; the migration gates that prove a
migration (`check:pglite`, `check:lifecycle`) are separate scripts in `package.json`.

## Where tests live

| Test is about | Put it in |
|---|---|
| The whole app, or one flow across several modules | here, `src/__tests__/` (or `e2e/` for a rendered flow) |
| A shared component | `src/components/<folder>/__tests__/` |
| An action | `src/actions/<domain>/__tests__/` |
| An engine in `src/lib` | `src/lib/__tests__/` (or `src/lib/<sub>/__tests__/`, for example `lib/intel`) |
| One module's screens | `src/modules/<module>/__tests__/` |
| Public booking or marketing site | `src/booking/**/__tests__/`, `src/marketing/__tests__/` |

Recently moved: test files that used to sit beside their source in `components/ui`,
`components/records`, `components/ui/module-shell` and `lib/intel` now live in `__tests__/`
subfolders there. Update imports (one level up, `../`) if you move a test.

`src/archive/` suites are kept but excluded from the run (see `vitest.config.ts`).
