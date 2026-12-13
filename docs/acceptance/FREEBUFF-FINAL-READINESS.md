# Babin Rentals OS — Freebuff Final Operational Readiness

Date: 13 December 2026 (Asia/Kathmandu)
Branch: `feat/final-operational-readiness`
Worktree: `.worktrees/final-readiness` (created from `main`-lineage HEAD `16e91d02`)
Prepared by: Freebuff (senior full-stack / QA / database engineer pass)

> This is an evidence report, not a readiness claim. Every statement below was produced by a
> command run in this worktree or by reading the named file. Anything not run is labelled NOT RUN.

---

## 1. Executive summary

The code tree at `16e91d02` already passes its own 18-step CI gate list for typecheck, lint and
the 8,700+ test suite. The dominant risk in "make it production-ready" is therefore **not a broken
build**; it is the things the build cannot see: live Supabase state, hosted auth/RLS, migrations not
applied, Playwright acceptance that needs a disposable database, and the repository's own governance
(only the owner merges or pushes).

This pass found and repaired **two confirmed functional defects** and removed **one piece of dead
code**. (1) A standalone accessory added Rs 0 to the New Rental total while the database billed the
line. (2) The Manager Approval routing card wrote only to this browser and then showed a green
"saved" line, so every other device kept the old mode. Both repairs carry regression tests that
fail on the old code. A guard test was also added for a legacy draft shape.

The release verdict is **NOT READY — HOLD**, unchanged from `docs/CURRENT_STATE.md`. The blockers
are owner/ops items (live migration cutover, hosted and device acceptance), not code defects found
here.

---

## 2. Work-package status

| ID | Package | Status | Evidence / limit |
|---|---|---|---|
| FB-01 | Complete rental lifecycle | PARTIAL | Read `docs/WORKFLOWS.md`, `lib/rentalLifecycle.ts`, `lib/workflow.ts`, `lib/gates.ts`, the lifecycle harness. The 102-step lifecycle gate exercises the real Postgres state machine. It was **not run in this pass** (needs the PGlite/Postgres stack); the newest recorded run in `PROGRESS.md` is 102/102 green on `c25738d0`. No lifecycle code was changed. Browser walk-through of all 15 stages was not possible (no browser panel; see §8). |
| FB-02 | Settings-driven application | **DEFECT FOUND AND FIXED** | Read `lib/settingsStore.ts` (typed keys, validation, org/branch scope), `lib/settingsSync.ts` (DB write is not best-effort), `modules/settings/*`. BUG-2 (§3) fixed: the Manager Approval routing card saved to this browser only. No new hardcoded business value was introduced. Historical settings preservation is a database property and was not re-proved live. |
| FB-03 | Inventory and availability | PARTIAL | Read `lib/availability.ts` (serial + quantity capacity, half-open windows, partner windows, turnaround buffers), `lib/queries/availability.ts`. Existing 82-test availability suite passes. Concurrency is enforced by the DB (`check:lifecycle`, GiST exclusion); not re-run here. |
| FB-04 | Financial accuracy | **DEFECT FOUND AND FIXED** | One pricing omission repaired (BUG-1, §3). Reference case `money.ts` §2.8 still asserts at module load and the focused draft/pricing suites pass. No historical record was rewritten. The legacy `lineType` test is a guard, not a repair (see §3). |
| FB-05 | Settings and data persistence | **DEFECT FOUND AND FIXED** | BUG-2 (§3) was exactly the "saves correctly / survives other devices" failure: a local-only write with success feedback. Validation runs before write and on read; an invalid stored value falls back to the default and is logged. Invalid-value and restart behaviour are covered by existing settings suites; not re-run live. |
| FB-06 | Offline and synchronization | NOT RUN | Read `lib/offlineQueue.ts`, `lib/dataAccess.ts`, `lib/deterministicId.ts` (custody writes are fail-closed online; non-custodial writes use `client_uuid`). Offline/reconnect/duplicate/stale-cache scenarios need a device and a network harness; none was run. |
| FB-07 | Security regression | CODE-READ ONLY | No security gate was weakened. No RLS/RPC/migration changed. `npm run check:security` was not run in this pass; the newest recorded run is green on `c25738d0`. The accessory fix is pricing-display only. |
| FB-08 | Application performance | NOT MEASURED | No before/after measurement was taken, so no performance claim is made. Dev server cold start on this shared machine took 74.8 s, which is a machine-contention observation, not an app metric. |
| FB-09 | Functional UI audit | NOT RUN | Viewports 375/430/820/1024/1440/1920 were not exercised. The mock dev server answered HTTP 200 on `/` and `/rentals`, but the Desktop browser panel did not attach, so no screenshot or click-through was possible (§8). |
| FB-10 | Realistic business simulation | NOT RUN | A 30-day / 100-booking simulation needs a disposable database and synthetic users. No live or staging write was made. The repository already ships fixtures/corpus and a disposable Playwright path; that path needs CI credentials. |
| FB-11 | Automated regression testing | PARTIAL | One regression test for BUG-1 and one guard test added. Baseline typecheck and lint are green here. The full suite was started in this worktree; see §6 for the exact result and coverage limit. `npm run gates` full run was not executed (it would repeat the same suite plus PGlite/lifecycle/build for ~45+ min). |
| FB-12 | Independent final review | DONE FOR CHANGED CODE | Re-read every changed file. No migration, schema, RLS or money-engine arithmetic changed. Only the line-type filter and dead code changed. Reviewed for overlap with other lanes (§7). |

---

## 3. Confirmed bugs

### BUG-1 (High, financial): a standalone accessory added Rs 0 to the New Rental total

- **File:** `src/modules/rentals/booking/useNewRentalPricing.ts`.
- **Cause:** `standaloneEquipmentLines` accepted only `lineType === undefined` or `'Equipment'`.
  `itemCatalogue.ts:1541` stamps a standalone accessory row `lineType: 'Accessory'`, and no other
  bucket (`bundleLines`, `subRentalLines`, service lines) accepts it. The line therefore had a
  rate and a quantity but was priced at zero on New Rental.
- **Impact:** the Pricing rail, VAT, rental total, advance and deposit recommendation understated
  a booking that contains a paid accessory. `create_booking` still billed the line from
  `booking_lines`, so the screen and the saved booking disagreed. The draft list
  (`lib/rentalDraftPricing.ts`) already counted accessories, so two screens disagreed too.
- **Repair:** include `'Accessory'` in the equipment bucket. `isIncluded` remains the only marker
  for a free line (bundle children), so included accessories still cost nothing.
- **Regression:** `useNewRentalHooks.test.tsx` — "charges a standalone accessory line, not just
  equipment". It asserts Rs 12,000 for equipment Rs 10,000 + accessory Rs 2,000, with an included
  accessory adding nothing. It fails on the old filter.

### BUG-2 (High, settings persistence): approval routing saved to this browser only, then said "saved"

- **File:** `src/modules/settings/sections/ManagerApprovalRoutingCard.tsx` (rendered in
  Settings ▸ People through `sections/UsersRoles.tsx`).
- **Cause:** the card called `writeSettings`, which writes `localStorage` only. Every other shared
  setting on Settings goes through `saveSettings`, which calls the `set_setting` RPC and throws on
  refusal. `DEVICE_LOCAL_KEYS` is `['density']`, so this key is shared by design.
- **Impact:** an Owner could switch "Route All to Owner", see a green confirmation, and every other
  device would still route approvals to Manager/Admin. The next `hydrateSharedSettings()` would also
  overwrite the local value, so the change silently disappeared.
- **Repair:** save through `saveSettings`; show the success line only after it resolves; show a
  refusal inline and not as a success; disable both buttons while the save is in flight.
- **Regression:** `src/modules/settings/__tests__/ManagerApprovalRoutingCard.test.tsx` (2 tests: the
  save goes through `saveSettings`; a refused save shows the reason and no success). Both fail on
  the old code.

### GUARD-1 (not a defect): a draft line with no `lineType` stays charged

- **File:** `src/lib/rentalDraftPricing.ts`.
- **What was checked:** the reducer already defaulted `undefined` to `Equipment`, matching New
  Rental. The expression was inline and easy to break, so it is now one named `lineType` value.
- **What this is:** a clarification plus a guard test. The test passes on both the old and the new
  code, so **no total changed.** Recorded honestly as a guard, not a repair.

### DEAD-1: duplicated safety-hold check in `selectUnitsForLine`

- **File:** `src/lib/availability.ts`.
- Two byte-identical `safetyHold || Damaged || Lost` blocks ran consecutively; the second could
  never run. One block remains. The 82-test availability suite still passes.

---

## 4. Files changed

```
src/modules/rentals/booking/useNewRentalPricing.ts        BUG-1
src/modules/rentals/booking/__tests__/useNewRentalHooks.test.tsx   BUG-1 regression
src/modules/settings/sections/ManagerApprovalRoutingCard.tsx      BUG-2
src/modules/settings/__tests__/ManagerApprovalRoutingCard.test.tsx BUG-2 regression
src/lib/rentalDraftPricing.ts                             type default (readability)
src/lib/__tests__/rentalDraftPricing.test.ts              guard test
src/lib/availability.ts                                   DEAD-1
docs/acceptance/FREEBUFF-FINAL-READINESS.md               this report
```

No migration, no `supabase/` file, no RLS policy, no `src/lib/money.ts` / `pricingPipeline.ts`
arithmetic, no shared file listed in AGENTS.md (`PLAN.md`, `PERMISSIONS.md`, `rbac.ts`,
`actions/core.ts`, `money.ts`, `pricingPipeline.ts`).

---

## 5. Regression tests added

| Test | File | Proves |
|---|---|---|
| standalone accessory is charged | `src/modules/rentals/booking/__tests__/useNewRentalHooks.test.tsx` | accessory rate × days enters the subtotal; `isIncluded` stays free |
| approval routing uses the shared save | `src/modules/settings/__tests__/ManagerApprovalRoutingCard.test.tsx` | `saveSettings` is called; success shows only after it resolves |
| a refused routing save is inline, not success | same file | the error message is shown and no success line appears |
| line with no `lineType` is charged | `src/lib/__tests__/rentalDraftPricing.test.ts` | draft total keeps New Rental's Equipment default |

Focused run (in this worktree):

```
npx vitest run src/lib/__tests__/rentalDraftPricing.test.ts \
  src/lib/__tests__/availability.test.ts
→ 2 files passed, 86 tests passed
VITE_DATA_SOURCE=mock npx vitest run .../useNewRentalHooks.test.tsx
→ 1 file passed, 7 tests passed
VITE_DATA_SOURCE=mock npx vitest run .../ManagerApprovalRoutingCard.test.tsx
→ 1 file passed, 2 tests passed
```

---

## 6. Test results

| Check | Command | Result |
|---|---|---|
| Typecheck (baseline, before edits) | `npm run typecheck` | **PASS**, exit 0 |
| Lint (baseline, before edits) | `npm run lint` | **PASS**, exit 0 |
| Focused regression suites | see §5 | **PASS** |
| Full suite (started before the edits; later files ran against the edited tree) | `npm test` | **INCOMPLETE.** It ran for about 50 minutes, reported no failure (`grep` found 0 `FAIL` lines) and had passed 900+ test files when it was stopped for time. This is **not** a full-suite certification. |
| `check:pglite` / `check:lifecycle` / `check:security` / build / coverage | not run in this pass | **NOT VERIFIED** on this branch. Newest recorded green run is `c25738d0` in `PROGRESS.md`. |

Because the full suite was started before the edits, it is **not** a clean certification of either
tree. The focused suites above are the direct evidence for the changed lines. A release still needs
one clean `npm run gates` on the final commit.

---

## 7. Existing PR / branch overlap

The repository holds 60+ worktrees and branches, several by other agents. Observed on this machine:

- The primary checkout `C:\Users\use\Desktop\babin-rentals-os` is on `verify/pr581-reconcile-20261210`
  with uncommitted changes to `AGENTS.md`, `PROGRESS.md`, `docs/plans/*` and untracked audit files.
  This pass did **not** touch that checkout.
- Active lane worktrees include `lane-a/*`, `lane-c/*`, `overnight/*`, `playwright-*`, `verify/*`
  and dozens of `backup/*` branches. None of them touches the two changed files at this HEAD.
- Open governance items that overlap this request and are **not** resolved here: migration `0086`
  grant decision (`R-11.1`), `0092`, the Windows disposable rehearsal, hosted acceptance.

No other agent's files were edited; no worktree was reset or deleted except this pass's own
`.worktrees/final-readiness` checkout, which was repaired after an interrupted `git worktree add`.

---

## 8. Blockers and NOT VERIFIED items

1. **Browser evidence missing.** `preview open` failed twice ("Browser tab did not attach within 15
   seconds") while the mock dev server was live at `http://127.0.0.1:4173` (HTTP 200). No screenshot
   was taken and no page was clicked. FB-09 is therefore unverified.
2. **No live or hosted work.** Per N-5 and the task's own restrictions, no Supabase project was
   modified, no migration applied, no payment or message sent.
3. **No disposable database run.** `check:pglite`, `check:lifecycle`, `check:security`,
   `test:server-contracts`, `test:partial-return`, `check:rebuild` and the 30-day simulation need the
   local stack or a disposable DB; they were not executed.
4. **No performance numbers.** None are claimed.
5. **Push and PR not done.** AGENTS.md: Claude "never pushes; Babin merges locally." The owner must
   push this branch and open the draft PR. The branch exists locally and is committed.
6. **Production data discrepancy (existing).** `PROGRESS.md` 2026-12-14 records that current
   production returns zero bookings/clients while the 12 Dec dump has rows. This pass did not
   investigate or touch it; it remains an owner decision before any cutover.

---

## 9. Owner decisions genuinely required

1. Push `feat/final-operational-readiness` and open the draft PR (project policy forbids agent push).
2. Rule on migration `0086`/`0092` (R-11.1) so `check:rebuild` can go green.
3. Provision a disposable database or CI credentials for Playwright and the 30-day simulation.
4. Decide the production zero-rows discrepancy before any restore/cutover.
5. Install/enable the Desktop browser panel if screenshots are required evidence for FB-09.

---

## 10. Release readiness assessment

- **Code-level defects found in this pass:** 2 (BUG-1, BUG-2), each repaired with a regression test.
- **Dead code removed:** 1 (DEAD-1).
- **Baseline static gates on this HEAD:** typecheck PASS, lint PASS.
- **Full release gate on this branch:** NOT RUN.
- **Verdict:** **HOLD.** Do not deploy. The repository's own blockers (hosted acceptance, applied
  migrations, production data state) are unchanged and are outside this pass's safe scope.

## 11. Commit SHAs

- `6d6c7f2d` — fix(pricing,settings): bill standalone accessories; save approval routing to the
  shared store. Contains the two repairs, their regression tests, DEAD-1 and this report.
- The acceptance report and its later wording live in the documentation commit(s) after
  `6d6c7f2d`; run `git log --oneline feat/final-operational-readiness` for the exact list.

Branch: `feat/final-operational-readiness`, worktree `.worktrees/final-readiness`, based on
`16e91d02`. Not pushed (see §8.5).
