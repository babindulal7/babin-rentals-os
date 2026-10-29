# T2-12 local verification

Branch: `lane-a/T2-12-id-collectors-review`. Continued the existing 0182 migration claim. All identity records used by these checks are synthetic.

The implementation requires a complete, valid ID on file for full and partial handover, independently of the receiver verification override. Collectors are selected explicitly; changing the receiver invalidates the receiver signature. ID numbers are masked below Manager+, and private photos are limited to scoped Manager+ and the owning Client. Client accounts have no identity mutation path.

## Database checks

- Migration rebuild: 179/179. No anonymous view leaks or unauthorized anonymous RPCs; 102 definer search paths pinned.
- Lifecycle: 39/39, including L39 identity proof and privacy. Rebuild and lifecycle passed in the same sequential run.
- Dedicated identity suite: 134 assertions across nine roles, real Postgres/RLS.
- Expanded security gate: passed, including identity suite.
- Partial return: 58/58.
- Server contracts: 58/58.
- Booking financial integrity: passed.

Migration 0182 is **WRITTEN and locally VERIFIED**. It has not been APPLIED or PRODUCTION-VERIFIED. Hosted Auth, PostgREST and Storage behavior still require staging acceptance; PGlite does not certify hosted Storage.

## Application checks

- Typecheck and ESLint: passed.
- Production build: passed, including PWA precache generation.
- Contrast: 106/106.
- Shell lint: passed, 800 files.
- Receipt regressions: 11/11 with workspace-local TEMP/TMP. The initial sandbox temporary-directory run failed two atomic rename operations with EPERM.
- UI-copy lint: passed after removing an internal rule citation from the existing offline photo message in `src/modules/operations/OperationEvidenceStatus.tsx`. No behavior changed.
- Full mock suite: NOT VERIFIED. The first complete attempt reported 473/477 files and 5842/5846 tests passing. Three suites and the JSON reporter hit ENOSPC; four Handover regressions needed valid permanent-ID fixtures, and Packing's offline tests needed a maintenance-query stub. The fixtures are repaired; focused checks are running outside the sandbox write limit before another complete run.
- Focused mock/storage/role checks: 197/197 passed during implementation.

## Browser acceptance

`scripts/verify-client-identities-ui.mjs` uses isolated Chrome against localhost mock mode and blocks external requests. All 15 checks passed: first-client proof required; Owner/Warehouse handover and client documents at 375, 820 and 1440 px without horizontal overflow; explicit one-tap collector selection; reused ID proof; Owner photo viewing; Warehouse number masking and photo denial; offline refusal for both roles. No browser page errors. Results and 12 screenshots are in `browser/`. Representative screenshots were visually inspected.

Full command output is under ignored `artifacts/t2-12/`. Card remains doing until outstanding checks are resolved. Babin owns merge and hosted migration application.
