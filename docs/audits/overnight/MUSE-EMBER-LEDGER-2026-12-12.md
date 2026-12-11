# Muse Ember overnight ledger — 2026-12-12

Starting SHA: `16e91d02ce870b11b6a8669b195264b9efdfc3bb` (HEAD of `verify/pr581-reconcile-20261210`; local `main` is older `0708655b`)
Branch: `overnight/muse-ember-completion-20261212` · Worktree: `../babin-rentals-muse-20261212`

## Conflict avoidance
- Other overnight branches `overnight/freebuff-functional-hardening-20261212` and
  `overnight/opencode-release-acceptance-20261212` were both still at the starting SHA
  when inspected (no divergent commits). Files they are likely to own (CI/release,
  migrations, `scripts/windows*`, PROGRESS.md, shared files in AGENTS.md) are avoided.
- Open PRs at start: #573–#599 (release/migration reviews). None edited.

## Discovery (ME-01)
- 248 `TODO` hits in `src`+`scripts`; virtually all are intentional `TODO(decision)`
  markers (owner decisions pending) — **not** implemented, per instructions not to
  invent behaviour. No `FIXME`/`HACK` clusters found.
- Confirmed demonstrable defects in pure utilities (ME-03/05/06/07):
  1. `csvCell` (`src/lib/csv.ts:164`) — spreadsheet formula injection: string cells
     starting `= + - @` (after optional whitespace/tab) are emitted raw.
  2. `rentalDaysBetween` (`src/lib/rentalDays.ts:116`) — invalid
     `rentalDayStartMinutes` (NaN/fractional/out-of-range) yields `NaN` days instead
     of `null`; `formatRentalDays(NaN)` renders `"NaN Days"`.
  3. `clock`/`clockPad`/`grouped` (`src/lib/format.ts`) — fractional/negative/NaN
     minutes and non-finite amounts render garbage (`7:30.5 AM`, `NaN`, `Infinity`).
  4. `operationalDayBounds` (`src/lib/operationalDay.ts:124`) — invalid AD day
     strings (`2026-02-30`) silently roll over instead of throwing.
  5. `searchEntityLookup` (`src/lib/queries/entityLookup.ts:356,391,419`) — raw
     search term interpolated into PostgREST `or(ilike…)`; `,`/`(`/`)` in a term
     changes filter shape. Central `sanitiseSearchTerm` (`listQuery.ts:108`)
     already exists and is used by `stockAudits`/`useList` — consolidate onto it.

## Batches
- [x] B1 pure-util fixes + regression tests (csv, rentalDays, format, operationalDay) — targeted vitest green
- [x] B2 entityLookup sanitisation (ME-03/06) — new suite green
- [x] B3 local diagnostics script (ME-11) + tests — `node --test` 3/3 green
- [x] B4 staff training / role guides / troubleshooting (ME-18/19/20)
- [x] B5 verification, morning delivery report (ME-21/22) — see MUSE-EMBER-COMPLETION-2026-12-12.md

## Verification so far
- `npx vitest run` (csv, format, operationalDay, entityLookup): 37 passed.
- `VITE_DATA_SOURCE=mock npx vitest run` (rentalDays, deliveryTypeLabel, bookingNo, money, nepal-datetime-security): 106 passed.
- `npm run typecheck`: clean. `npm run lint`: clean.
- `node --test scripts/check-local-diagnostics.test.mjs`: 3/3 passed; report contains no env values.
- `npm ci` died under multi-agent contention; verified byte-identical lockfile hash and
  junctioned the main checkout's `node_modules` instead (same SHA). Partial install kept
  aside as `node_modules.partial-muse` (locked files) — not committed.
- Downstream suites: ReportToolbar+monitoring+calculators+listQuery 115 passed;
  Clients.reorg+clientFacets+ImportCenter 38 passed. `npm run build`: built in 1m35s.
- Full gates (check:pglite/lifecycle etc.) NOT run — multi-agent contention; documented.

## Notes
- Duplicate local CSV quoters remain in `ClientsDirectory.tsx` (will consolidate),
  `Documents.tsx`, `AddBundle.tsx`, `Inventory.tsx`, `Maintenance.tsx`,
  `Warehouses.tsx`, `settings/sections/shared.tsx` — documented, not mass-edited
  (likely Freebuff-owned modules).
- Raw `.or(ilike.%term%)` sites remain in `cases.ts`, `documents.ts`,
  `globalSearch.ts`, `productAvailability.ts`, `BarcodeLookupModal.tsx`
  (likely Codespaces/backend-owned) — documented in delivery report.
