# Overnight completion — Muse Ember — 12 Dec 2026

- **Branch:** `overnight/muse-ember-completion-20261212` (isolated worktree)
- **Start SHA:** `16e91d02ce870b11b6a8669b195264b9efdfc3bb` (HEAD at start; local `main` is older)
- **End SHA:** the docs commit carrying this file, on top of `dcdf6be1` — see
  `git log --oneline overnight/muse-ember-completion-20261212` (3 functional/docs
  commits + this report). Nothing merged; no other branch touched.

## Work packages

### ME-01 Unfinished-feature discovery (audit, no behaviour invented)
248 `TODO` hits in `src`+`scripts`; virtually all are intentional `TODO(decision)`
owner-decision markers. None implemented — each needs an owner ruling. No
FIXME/HACK cluster found.

### ME-03/05/06/07 Actual defects repaired (commit `dd9e0bf8`, `9a1b5655`)
1. **CSV formula injection** — `csvCell` (`src/lib/csv.ts`): string cells starting
   `= + - @ |` (after optional whitespace/tab) are now `'`-prefixed so Excel/Sheets
   read them as text. Plain numbers and numeric strings (e.g. `+977…` phones,
   `-500`) are unchanged. All central-`csvCell` exports inherit the fix.
2. **Duplicate quoter consolidated (ME-03)** — `ClientsDirectory.tsx` had its own
   `csvCell` that also missed `\r` quoting; replaced with the central helper.
3. **Rental-day guards** — `rentalDaysBetween` returns `null` for a non-integer /
   out-of-range day-start instead of `NaN`; `formatRentalDays` renders the
   fallback for NaN/negative/zero instead of `"NaN Days"`/`"0 Days"`.
4. **Clock/grouping guards** — `clock`/`clockPad` floor and wrap minutes
   (450.9 → 7:30 AM, −30 → 11:30 PM, 1440 → 12:00 AM); non-finite → `—`.
   `grouped(NaN/Infinity)` → `—` instead of literal `NaN`/`Infinity`.
5. **Operational-day validation** — `operationalDayBounds` now refuses
   non-existent AD days (`2026-02-30`, `2026-13-01`) instead of silently rolling
   over via `Date.parse`; leap day `2028-02-29` accepted. Kathmandu 06:00 rule
   and all existing boundary tests unchanged.
6. **Search filter injection (ME-06)** — `searchEntityLookup` interpolated the raw
   term into PostgREST `or(ilike)` clauses; `, ( ) . *` reshaped the filter.
   DB clauses now use the existing central `sanitiseSearchTerm`; a term that
   sanitises to empty sends no clause. Local mock matching keeps the raw term.

### ME-11 Local diagnostics (commit `dcdf6be1`)
`scripts/check-local-diagnostics.mjs` — development-only, names-only report:
env names present/missing, file presence, migration count, standard scripts,
with `--strict` exit 1. Never prints values, never reads `.env.local` contents,
no endpoint.

### ME-13 Configuration consistency
`.env.example` documented 5 of the 12 `VITE_*` names the code reads. Added
`VITE_DATA_SOURCE`, `VITE_DEV_AUDIT_LOG`, `VITE_ENABLE_PROTOTYPE_CATALOGUE`,
`VITE_VAPID_PUBLIC_KEY`, `VITE_GA4_ID`, `VITE_META_PIXEL_ID` with accurate
one-line descriptions, blank values. No production settings touched.

### ME-18/19/20 Documentation
`docs/runbooks/STAFF_OPERATIONS_HANDBOOK_2026-12-12.md` — shift flow
(morning → reconciliation), per-role guides derived from `PERMISSIONS.md` §2–§3
(nine roles, money-blind rules), and a troubleshooting table split into staff
actions vs administrator-only actions. Labelled as not live-build-verified.
(Existing T9-07 training/NE quick sheets were left untouched.)

### Audits with no change (evidence-based)
- **ME-08 calculators:** existing suite green (`calculators.test.tsx`, 15 tests);
  no unfinished calculator found that is specified and unowned.
- **ME-10 notifications:** Header unread count refreshes on realtime + internal
  update event + window focus; drawer count derives from `isRead`. No confirmed
  drift defect.
- **ME-12 error messages:** `formatStaffErrorMessage` never echoes raw error
  text (tested). Module-level `error.message` surfaces are mostly designed
  action/gate messages; mass-editing them risks Freebuff-owned modules — left
  documented, not changed.
- **ME-14 fixtures:** per-suite synthetic fixtures + `deterministicId` already
  provide deterministic IDs/tests; no shared-helper duplication worth a new
  abstraction (would have been dead code).
- **ME-16 dead code:** only removal is the duplicate `csvCell` above (verified
  single call-site in that file, now imports central).
- **ME-17 dependencies:** 20 deps + 24 devDeps, all `^` ranges. During install,
  npm warned `eslint@9.39.5` is deprecated — flag for independent review.
  No lockfile/version changes made.

## Regression tests added
- `src/lib/__tests__/csv.test.ts` — formula-injection suite (9 cases).
- `src/lib/__tests__/rentalDays.test.ts` — invalid day-start → null; NaN/0 label.
- `src/lib/__tests__/format.test.ts` — fractional/wrap/negative minutes; non-finite grouping.
- `src/lib/__tests__/operationalDay.test.ts` — invalid dates throw; leap day OK.
- `src/lib/queries/__tests__/entityLookup.test.ts` — NEW: clause shape for
  adversarial term, ordinary term, all-punctuation term (mocked supabase).
- `scripts/check-local-diagnostics.test.mjs` — NEW: names present/missing,
  blank = missing, report contains no synthetic secret values.

## Exact verification commands and results
```
node --test scripts/check-local-diagnostics.test.mjs        → 3/3 pass
node scripts/check-local-diagnostics.mjs                    → report sane (284 migrations)
npx vitest run csv.test.ts format.test.ts operationalDay.test.ts entityLookup.test.ts
                                                          → 37 passed
VITE_DATA_SOURCE=mock npx vitest run rentalDays.test.ts deliveryTypeLabel.test.ts
  bookingNo.test.ts money.test.ts nepal-datetime-security.test.ts
                                                          → 106 passed
VITE_DATA_SOURCE=mock npx vitest run ReportToolbar.test.tsx monitoring.test.ts
  calculators.test.tsx listQuery.test.ts                  → 115 passed
VITE_DATA_SOURCE=mock npx vitest run Clients.reorg.test.tsx clientFacets.test.ts
  ImportCenter.test.tsx                                   → 38 passed
npm run typecheck                                           → clean
npm run lint                                                → clean
npm run build                                               → built in 1m35s, PWA ok
```
Note: a bare `npx vitest run` without `VITE_DATA_SOURCE=mock` fails
`rentalDays.test.ts` at import (supabase client guard) — pre-existing behaviour;
`npm test` forces mock (T0-10). Full gates suite (`npm run gates`,
check:pglite/lifecycle) was **not** run: three agents share this machine and
instructions said to avoid simultaneous full suites. No assertion weakened,
no test removed.

Environment note: `npm ci` in this worktree was disrupted by multi-agent
contention (finished after 34m writing into a renamed tree). Lockfile hash was
verified byte-identical to the main checkout and its `node_modules` junctioned
for test/build runs; the partial tree was deleted.

## Files modified
`src/lib/csv.ts`, `src/lib/rentalDays.ts`, `src/lib/format.ts`,
`src/lib/operationalDay.ts`, `src/lib/queries/entityLookup.ts`,
`src/modules/clients/ClientsDirectory.tsx`, `.env.example`,
5 test files (4 extended, 1 new under `src/lib/queries/__tests__/`),
`scripts/check-local-diagnostics.mjs` (+test), this report, the ledger
(`MUSE-EMBER-LEDGER-2026-12-12.md`), and the staff handbook. No migrations,
no shared files from AGENTS.md, no PROGRESS/PLAN edits.

## Conflicts avoided
- Other overnight branches were still at the start SHA when inspected; CI/release,
  migrations, `scripts/windows*`, PROGRESS.md and AGENTS.md shared files avoided.
- PRs #573–#599 untouched.

## Remaining blockers / follow-ups for owner or other lanes
1. **Raw `.or(ilike.%term%)` sites remain** in `queries/cases.ts`,
   `queries/documents.ts`, `queries/globalSearch.ts`,
   `queries/productAvailability.ts` and `BarcodeLookupModal.tsx` — same
   sanitisation applies; left to the backend lane to avoid overlap.
2. **Local CSV quoters remain** in `Documents.tsx`, `AddBundle.tsx`,
   `Inventory.tsx`, `Maintenance.tsx`, `Warehouses.tsx`,
   `settings/sections/shared.tsx` (always-quote variants; formula injection
   still applies there) — consolidate onto `csvCell` in their lanes.
3. `clients.ts` strips only `,()` instead of using `sanitiseSearchTerm`.
4. Dependency ranges are all `^`; `eslint@9.39.5` deprecated per npm — review
   pinning/upgrades in a dedicated change (not done here).
5. Full gate suite + `check:pglite`/`check:lifecycle` unverified on this branch
   (contention); run before merge per AGENTS.md gate list.

## Recommended next actions
1. Run the full AGENTS.md gate list on this branch, then merge via Babin.
2. Apply `sanitiseSearchTerm` to the remaining sites in (1)/(3) above.
3. Consolidate the remaining local CSV quoters in (2) onto `csvCell`.
4. Schedule the exact-pin dependency review flagged in ME-17.
