# T2-12 local verification

Branch: `lane-a/T2-12-id-collectors-review`. Implementation commit: `cf219550`. Continued the existing 0182 migration claim. All identity records used by these checks are synthetic.

The implementation requires a complete, valid ID on file for full and partial handover, independently of the receiver verification override. Collectors are selected explicitly; changing the receiver invalidates the receiver signature. ID numbers are masked below Manager+, and private photos are limited to scoped Manager+ and the owning Client. Client accounts have no identity mutation path.

## Database checks

- `npm run check:pglite`: 179/179. No anonymous view leaks or unauthorized anonymous RPCs; 102 definer search paths pinned.
- `npm run check:lifecycle`: 39/39, including L39 identity proof and privacy. Rebuild and lifecycle passed in the same sequential run.
- `npm run test:client-identities`: 134 assertions across nine roles, real Postgres/RLS.
- `npm run check:security`: passed, including identity suite.
- `npm run test:partial-return`: 58/58.
- `npm run test:server-contracts`: 58/58.
- `node scripts/test-booking-financial-integrity.mjs`: passed.

Migration 0182 is **WRITTEN and locally VERIFIED**. It has not been APPLIED or PRODUCTION-VERIFIED. Hosted Auth, PostgREST and Storage behavior still require staging acceptance; PGlite does not certify hosted Storage.

## Application checks

- `npm run typecheck` and `npm run lint`: passed, no errors or warnings.
- `npm run build`: passed, including PWA precache generation.
- `npm run check:contrast`: 106/106.
- `npm run lint:shell`: passed, 800 files.
- `node --test scripts/test-receipt.test.mjs`: 11/11 with workspace-local TEMP/TMP. The initial sandbox temporary-directory run failed two atomic rename operations with EPERM.
- `npm run lint:ui-copy`: passed, including its five regressions, after removing an internal rule citation from the existing offline photo message in `src/modules/operations/OperationEvidenceStatus.tsx`. No behavior changed.
- Repaired-test acceptance: 5/5 suites, 31/31 tests passed outside the sandbox, without unhandled errors.
- `VITE_DATA_SOURCE=mock npm test -- --maxWorkers=2 --retry=1`: **477/477 files, 5857/5857 tests passed**, no skipped tests. Complete JSON and a valid, successful full-suite receipt bound to `cf219550`; source fingerprint unchanged. One retry was allowed. Earlier sandbox ENOSPC and four-worker timeouts are superseded by this passing full run. Older Handover fixtures now include required permanent-ID proof, and Packing's offline tests isolate their maintenance query.
- Focused mock/storage/role checks: 197/197 passed during implementation.
- `VITE_DATA_SOURCE=mock npm run test:coverage -- --maxWorkers=2 --retry=1`: **477/477 files and 5857/5857 tests passed**, no failures or skipped tests. Valid, successful full-suite coverage receipt bound to `3b261e5d`, source fingerprint unchanged. Across the configured `src/lib`, `src/actions` and `src/modules` scope: **68.44% statements, 75.34% branches, 51.74% functions, 68.38% lines**. Local LCOV and HTML reports: `artifacts/coverage-runs/dd7136a4-0890-4581-b533-8cdef3c21d88/`.
- `npm run completion`: passed (exit 0), regenerated from matching migration, lifecycle, full-suite and coverage receipts. `npm run lint:progress`: passed.

## Browser acceptance

`scripts/verify-client-identities-ui.mjs` uses isolated Chrome against localhost mock mode and blocks external requests. All 15 checks passed: first-client proof required; Owner/Warehouse handover and client documents at 375, 820 and 1440 px without horizontal overflow; explicit one-tap collector selection; reused ID proof; Owner photo viewing; Warehouse number masking and photo denial; offline refusal for both roles. No browser page errors. Results and 12 screenshots are in `browser/`. Representative screenshots were visually inspected.

Full command output is under ignored `artifacts/t2-12/`. The card is **done — awaiting merge**. Babin owns merge and hosted migration application. No push or merge was performed. No new TODO(decision).
