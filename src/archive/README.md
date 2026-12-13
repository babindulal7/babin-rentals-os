# `src/archive/` — ruled-out screens, kept but switched off

**Do not import from this folder. Do not build from it.** Nothing in the app should depend on
anything here.

Code under `src/archive/` was ruled out of the application. It is kept (nothing is deleted in this
product: [Law 3](../../docs/PRODUCT_RULES.md)) but it is outside every automated check, so it is
not compiled, bundled, tested or linted, and it can be out of date or broken without anyone being
told.

## What is in it now

Five tracked files (`git ls-files src/archive`):

| Path | What it is |
|---|---|
| `actions/inspections/startInspection.ts` | Inspection action, marked `implemented: false` ("NOT BUILT") |
| `actions/inspections/passInspection.ts` | same |
| `actions/inspections/failInspection.ts` | same |
| `actions/inspections/__tests__/inspections.test.ts` | the suite for those three; asserts they refuse to run |
| `tools/BundleQuickBuilder.tsx` | a bundle discount calculator ported from the early standalone prototype, with a hard-coded catalogue |

The three inspection files import `'../core'` and `'../../events/eventBus'`. Those paths resolve
to `src/archive/actions/core` and `src/archive/events/eventBus`, which do not exist, so these files
would not compile if they were pulled back in unchanged. The real versions of those modules are
`src/actions/core.ts` and `src/events/eventBus.ts`.

Some comments elsewhere in `src/` mention `src/archive/SettingsOverview.tsx`. That file is not
tracked in this folder at this commit.

## How it is kept out

| Tool | Config | Effect |
|---|---|---|
| TypeScript (`npm run typecheck`, and the `tsc --noEmit` step of `npm run build`) | [`tsconfig.json`](../../tsconfig.json): `"exclude": ["src/archive"]` | Not part of the program, so not type-checked or compiled |
| Vitest (`npm test`) | [`vitest.config.ts`](../../vitest.config.ts): `exclude: [..., 'src/archive/**', ...]` | Suites here are not run, because they would test code nobody can reach |
| ESLint (`npm run lint`) | [`eslint.config.js`](../../eslint.config.js): `ignores: [..., 'src/archive/**', ...]` | Not linted |
| No-fixtures guard | [`scripts/check-no-fixtures.mjs`](../../scripts/check-no-fixtures.mjs) skips directories named `archive` | Not scanned |
| Vite build | no config entry needed | Vite only bundles what the entry point reaches, and nothing imports from here |

The first three rows come from reading those config files. If any of them changes, this table
is out of date.

## If a screen needs to come back

Per the note in `tsconfig.json`, restoring one means moving it back into `src/modules/` (or the
matching `src/` folder) and adding its route; its test suite moves with it. That is a product
decision: check [`PLAN.md`](../../PLAN.md) and [`docs/OPEN_DECISIONS.md`](../../docs/OPEN_DECISIONS.md)
first, and do not copy code out of here as a shortcut.

## Related

- Status of what is built and verified: [`PROGRESS.md`](../../PROGRESS.md),
  [`docs/CURRENT_STATE.md`](../../docs/CURRENT_STATE.md).
- The live feature folders: [`src/modules/`](../modules/README.md).
