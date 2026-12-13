# Babin Rentals OS — Freebuff Final Operational Readiness

Date: 14 December 2026 (Asia/Kathmandu)
Branch: `fix/accessory-pricing-approval-routing`
Base: `origin/main` at `9a06308f` (Merge PR #635)
Worktree: `.worktrees/final-readiness`
Prepared by: Freebuff (full-stack / QA / database engineer pass)

> This is an evidence report, not a readiness claim. Each result below was produced by a command run
> in this worktree at this head, or by reading the named file. Anything not run is labelled NOT RUN.

---

## 1. Executive summary

Two confirmed functional defects are repaired on a branch cut from current `main`:

1. A standalone accessory added Rs 0 to the New Rental total, while the database billed the line.
2. The Manager Approval routing card saved to one browser only and then showed a green "saved" line.

Each repair has a regression test that fails on the old code. This pass also adds coverage evidence
for accessory pricing (VAT, discount, deposit, draft total) and for approval routing (shared save,
new-session read, role gate), and it removes one duplicate safety-hold block.

The release verdict stays **NOT READY — HOLD**, for the same owner/ops reasons as before (live
migration cutover, hosted and device acceptance, production data state). No code blocker was found
in this pass.

---

## 2. Branch, main comparison and conflicts

`feat/final-operational-readiness` was based on the old `verify/pr581-reconcile-20261210` lineage
(`16e91d02`), 187 commits behind `origin/main`. A merge of current `main` into it produced **21
conflicts**, and after resolving them the tree still differed from `main` in **167 files** (13,376
insertions) of other lanes' stale, unmerged work — scripts, tests, migrations, documents. Pushing
that branch would have shipped unrelated changes and could have reverted newer main behaviour, so
the merge was aborted and the branch was left untouched.

The two commits were kept by cherry-pick onto current `main`:

| Original (preserved on `feat/final-operational-readiness`) | Clean branch commit |
|---|---|
| `6d6c7f2d` fix(pricing,settings) | `4731ed78` (same content, no conflicts) |
| `0dbb2cf0` docs(acceptance) | `6b71476a` (same content, no conflicts) |

Both original commits still exist: `git log --oneline feat/final-operational-readiness`.

`git diff --stat origin/main..HEAD` on the new branch = **8 files, 2 fixes and their tests**. No
conflict resolution was needed for either fix; `main` had not touched the two source files since the
original base.

Active PRs checked with `gh pr list --state open` (8 open on 14 Dec): #640, #639, #638, #637, #636,
#634, #633, #574. None of them touches `useNewRentalPricing.ts` or `ManagerApprovalRoutingCard.tsx`
(newest touch is the merged #377).

---

## 3. Work-package status

| ID | Package | Status | Evidence / limit |
|---|---|---|---|
| FB-01 | Complete rental lifecycle | PARTIAL | Lifecycle code unchanged. `check:lifecycle` needs the PGlite/Postgres stack and was **not run** here. |
| FB-02 | Settings-driven application | **DEFECT FIXED** | BUG-2: save moved to the shared `saveSettings` path. |
| FB-03 | Inventory and availability | PARTIAL | `availability.test.ts` passes. The DB concurrency gate was not re-run. |
| FB-04 | Financial accuracy | **DEFECT FIXED** | BUG-1: accessories priced. New VAT/discount/deposit test passed. |
| FB-05 | Settings and data persistence | **DEFECT FIXED** | BUG-2 plus a new-session read test. |
| FB-06 | Offline and synchronization | NOT RUN | Needs a device and network harness. |
| FB-07 | Security regression | CODE-READ ONLY | No RLS, RPC, migration or security gate was changed. `check:security` not run. |
| FB-08 | Application performance | NOT MEASURED | No number is claimed. |
| FB-09 | Functional UI audit | NOT RUN | No browser panel attached, so no screenshots or click-through. |
| FB-10 | Business simulation | NOT RUN | Needs a disposable database. |
| FB-11 | Automated regression testing | PARTIAL | Focused suites pass at this head; full suite not run (see §6). |
| FB-12 | Independent review | DONE FOR CHANGED CODE | Every changed file re-read; no arithmetic, schema or money-engine code changed. |

---

## 4. Confirmed bugs

### BUG-1 (High, financial): a standalone accessory added Rs 0 to the New Rental total

- **File:** `src/modules/rentals/booking/useNewRentalPricing.ts`.
- **Cause:** `standaloneEquipmentLines` accepted only `lineType === undefined` or `'Equipment'`.
  `itemCatalogue.ts:1541` stamps a standalone accessory `lineType: 'Accessory'`, and no other bucket
  accepts it, so the line had a rate and a quantity but was priced at zero.
- **Impact:** the Pricing rail, VAT, rental total, advance and deposit recommendation understated a
  booking that contains a paid accessory, while `create_booking` still billed the line from
  `booking_lines`. The genre of the line is preserved: the SQL gates exempt only `Service`,
  `Sub-rental` and `Manual item` from physical handling, so an accessory is physical stock, and the
  invoice preview maps it to the equipment bucket.
- **Repair:** add `'Accessory'` to the equipment bucket. `isIncluded` stays the only free marker.
- **Regression:** `useNewRentalHooks.test.tsx` — "charges a standalone accessory line, not just
  equipment" (Rs 10,000 + Rs 2,000 = Rs 12,000; an included accessory adds nothing).

### BUG-2 (High, settings persistence): approval routing saved to this browser only, then said "saved"

- **File:** `src/modules/settings/sections/ManagerApprovalRoutingCard.tsx`.
- **Cause:** the card called `writeSettings`, which writes `localStorage` only. Every other shared
  settings screen uses `saveSettings`, which calls the `set_setting` RPC and throws on refusal.
  `DEVICE_LOCAL_KEYS` is `['density']`, so this key is shared by design.
- **Impact:** an Owner could switch "Route All to Owner", see a green confirmation, and every other
  device kept routing to Manager/Admin. The next hydrate also overwrote the local value.
- **Repair:** save through `saveSettings`; show success only after it resolves; show a refusal
  inline; disable both buttons while the save is in flight.
- **Regression:** `ManagerApprovalRoutingCard.test.tsx` (3 tests: shared save and success; refusal
  inline with no success; Manager role blocked).

### GUARD-1 (not a defect): a draft line with no `lineType` stays charged

`lib/rentalDraftPricing.ts` already defaulted `undefined` to `Equipment`, matching New Rental. The
expression is now one named value, with a test. **No total changed**; recorded as a guard.

### DEAD-1: duplicated safety-hold check in `selectUnitsForLine`

`src/lib/availability.ts` had two byte-identical `safetyHold || Damaged || Lost` blocks in a row.
The second could never run. One remains; the 82-test availability suite passes.

---

## 5. Accessory pricing coverage (request item 4)

| Path | Where the accessory amount is handled | Evidence |
|---|---|---|
| New Rental equipment subtotal | `'Accessory'` in the equipment bucket | hook test, Rs 12,000 |
| VAT | pipeline taxes `gross − discount`; accessory is in gross | same test: taxable Rs 10,800, VAT Rs 1,404 |
| Manual discount | same test at 10%: discount Rs 1,200 | same test |
| Security deposit | flat gear rule in the hook, `max(Rs 5,000, gear)` | same test: deposit Rs 12,000 (was Rs 10,000 without the accessory) |
| Draft rental total | `calculateDraftTotal` counts `Equipment` + `Accessory` | new test: Rs 22,000 − 10% + 13% = Rs 22,374; included accessory adds nothing |
| Invoice | `previewInvoiceForBooking` maps `Accessory` → `Equipment Rental`; buckets sum it | existing `invoicePreview.test.ts` ("maps every booking_line_type…"): equipment bucket Rs 9,000,000 |
| Quotation | preview shows `booking.totalAmount`, the saved booking figure the DB bills | read `QuoteActionsMenu.tsx`; no second pricing engine |

Observed limitation, **not changed**: the quotation PDF (`exportDocumentPdf` from
`QuoteActionsMenu`, and `CREATE_DOCUMENT` → `generateAndStoreDocumentPdf`) is generated without line
rows or a total, so the PDF prints a header only. Its preview shows the booking total. This predates
this pass and is outside the two fixes; it is recorded so the owner can schedule it.

---

## 6. Checks at this head

| Check | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | **PASS**, exit 0 at this head |
| Lint | `npm run lint` (`eslint src --max-warnings 0`) | **PASS**, exit 0 |
| Focused tests | 5 files: `rentalDraftPricing`, `availability`, `managerApprovalRouting`, `ManagerApprovalRoutingCard`, `useNewRentalHooks` | **PASS**, 5 files, 0 failures |
| Production build | `npm run build` (`tsc --noEmit && vite build`) | **PASS**, exit 0, `✓ built`, 361 precache entries |
| Full suite, PGlite, lifecycle, security, rebuild, server contracts, Playwright, 30-day simulation | not run | **NOT VERIFIED** here; these need the local stack or a disposable DB and a long run |

Focused test command used:

```
VITE_DATA_SOURCE=mock npx vitest run \
  src/lib/__tests__/rentalDraftPricing.test.ts \
  src/lib/__tests__/availability.test.ts \
  src/lib/__tests__/managerApprovalRouting.test.ts \
  src/modules/settings/__tests__/ManagerApprovalRoutingCard.test.tsx \
  src/modules/rentals/booking/__tests__/useNewRentalHooks.test.tsx
```

---

## 7. Exact-head result

Run on the committed tree, in this order, on 14 Dec 2026:

```
npm run typecheck                     → exit 0
npm run lint                          → exit 0
focused vitest (5 files, see §6)      → exit 0, 5 files passed
npm run build (tsc --noEmit + vite)   → exit 0, "✓ built"
```

One earlier typecheck failed on a type in the new draft test helper (`lineType: string` where the
line type union is required). The helper takes `Partial<DraftLine>` now, and the re-run above is
green. No other check failed in this pass.

---

## 8. Blockers and NOT VERIFIED items

1. **No browser evidence.** The Desktop browser panel did not attach in the earlier pass, so FB-09
   has no screenshots.
2. **No hosted or live work.** No Supabase project, migration, payment or message was touched.
3. **No disposable database run.** Lifecycle, PGlite, rebuild, server contracts, partial return,
   security and the 30-day simulation were not executed.
4. **Push and PR are the owner's.** `AGENTS.md`: agents never push; the owner merges. Commands are
   in §9.
5. **Production data discrepancy (existing).** Production shows zero bookings/clients while the
   12 Dec dump has rows. Not investigated here; owner decision before cutover.
6. **Quotation PDF has no line rows** (see §5). Pre-existing, not fixed.

---

## 9. Owner handoff — exact commands

The branch is local and clean. To publish it and open a draft PR:

```bash
cd C:/Users/use/Desktop/babin-rentals-os
git worktree list                       # find the .worktrees/final-readiness path
cd .worktrees/final-readiness
git status                              # must be clean
git log --oneline -3                    # 4731ed78 fix commit, then the docs commit
git push -u origin fix/accessory-pricing-approval-routing
gh pr create --draft --base main --head fix/accessory-pricing-approval-routing \
  --title "fix(pricing,settings): bill standalone accessories; save approval routing to the shared store" \
  --body "Two confirmed defects with regression tests. See docs/acceptance/FREEBUFF-FINAL-READINESS.md for evidence and limits. No migration, RLS, money-engine or security gate changed."
```

If the push is refused by branch protection, the local commits are already complete; nothing else
is needed from this pass.

---

## 10. Commits

- `4731ed78` — fix(pricing,settings): bill standalone accessories; save approval routing to the
  shared store. Contains both repairs, BUG-1/BUG-2 tests, GUARD-1, DEAD-1 and this report's first
  version.
- A documentation commit after it updates this report with the exact-head checks.

Original commits preserved on `feat/final-operational-readiness`: `6d6c7f2d`, `0dbb2cf0`.
