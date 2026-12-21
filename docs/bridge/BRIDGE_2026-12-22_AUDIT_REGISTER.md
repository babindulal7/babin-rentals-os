# Booqable bridge audit register — 22 December 2026

**Scope.** Two bridges were checked:

1. **The app side** in this repository: Booqable hold sync (`sync_external_holds`), the T9 nightly reconcile SQL, the Booqable backup reconcile script, the import and cutover reconciliation libraries.
2. **The Booqable → Google Sheets bridge**: the Apps Script bound to the workbook "Babin Rentals — Booqable ChatGPT Bridge" and the "Babin Rentals Office Report" workbook. Its source code was **not reachable** (see `BRIDGE_2026-12-22_REMAINING_BLOCKERS.md`). The workbooks were read **read-only** with the Google Sheets connector on **2026-12-22 03:45–03:50 NPT** (21 Dec 21:58–22:05 UTC).

**Status labels.** REPRODUCED (shown failing with synthetic data) · FIXED_LOCALLY (fix plus a regression test green on this branch) · VERIFIED_IN_STAGING · LIVE_VERIFIED · UNVERIFIED (seen, cause not proven) · BLOCKED (needs access or a decision). Nothing in this register is VERIFIED_IN_STAGING or LIVE_VERIFIED.

**Privacy.** Order numbers and Booqable order UUIDs only. No client names, phones, emails or tokens.

**Owners.** *Agent* = fixed on this branch. *Babin* = owner decision or owner-only action. *Bridge maintainer* = whoever holds the Apps Script source.

## P0 — financial integrity and privacy

| ID | Finding | Evidence (time, source) | Status | Owner | Next step |
|---|---|---|---|---|---|
| F-01 | **Order #1674** (UUID `16212663-9e39-4c0d-9a28-4776bd80090d`, reserved, starts 2026-12-22 07:00 UTC): total Rs 11,526, paid Rs 0, due Rs 22,726. Due exceeds total − paid by **Rs 11,200**. Still present. | Bridge `Orders` tab, 03:47 NPT. Same as the 21 Dec report. | UNVERIFIED | Babin (O-89) | Read the Booqable order's deposit, collateral and adjustment fields. Do not change the due. |
| F-02 | **Second financial exception identified: order #1476** (UUID `99b65811-6f48-4230-aa38-5db254cd9c2a`, draft): total Rs 15,029, paid Rs 0, due Rs 40,029, delta **+Rs 25,000**. `Sync_Status` "2 financial balance exceptions" = #1674 and #1476 (the only two non-cancelled orders where due ≠ total − paid). | `Orders` + `Sync_Status`, 03:47 NPT | UNVERIFIED | Babin (O-89) | Same as F-01. |
| F-03 | **Seven cancelled orders hold payments**, Rs 96,345 in all (#44 70,000; #154 12,000; #968 1,000; #1293 5,000; #1338 5,085; #1557 1,000; #1624 2,260). Booqable shows due = −paid on each (money owed back). | `Orders`, 03:48 NPT | UNVERIFIED | Babin (O-90) | Confirm refund status in Booqable. No refund row is written by an agent. |
| F-04 | **Cancelled order #713 shows due Rs 12,147.50** (= its total). A cancelled order carrying its full total as owed. | `Orders`, 03:48 NPT | UNVERIFIED | Babin (O-90) | Confirm in Booqable. |
| F-05 | **Outstanding Rs 3,121,814.89 matches Booqable, but it nets three overpaid stopped orders** (#192 −16.90, #616 −1,000, #1636 −500). Owed-only total is **Rs 3,123,331.79**; offset Rs 1,516.90. The aggregate match does not prove per-order balances. | `Finance_Check` PASS + recomputed from `Orders`, 03:48 NPT | REPRODUCED (synthetic fixture, `bridge-invariants.test.mjs`) | Babin (O-91) | Report both figures; per-order exceptions listed in RECONCILIATION_RESULTS. |
| F-06 | **Bridge client data may be readable by anyone with the link** (`bridge_customers_secure_public_link` noted in `CRM_Data_Quality`). | Office Report `CRM_Data_Quality`, 03:50 NPT. Sharing setting itself not read. | UNVERIFIED | Babin (O-94) | Owner checks the sharing of that tab or file in Google Sheets. |
| F-07 | **App: hold sync lost lines.** Two lines of one bulk product in one Booqable order: the second overwrote the first (2 held instead of 3 summed). An empty period (end = start) was stored as an active hold. | Local PGlite repro, lifecycle Step L155 | REPRODUCED → FIXED_LOCALLY (migration 0329; rewritten 22 Dec to sum matching lines and keep each line ID, O-93) | Agent | Staging first, on Babin's approval (BR-07); live after backup (N-5). |
| F-08 | **App: the T9 nightly reconcile counted a Refund as money taken.** Payment total 950 for an Advance Payment of 700 and a Refund of 250; the app shows 700 (FI-03). | Local PGlite repro, lifecycle Step L156 | REPRODUCED → FIXED_LOCALLY | Agent | Confirm O-92. |
| F-09 | **App: the Booqable backup reconcile report always said VERIFIED** and printed fixed exception counts; an unreadable Booqable price became NaN. | `reconcile-booqable-backup.test.mjs`, 3 new tests fail against `main` | REPRODUCED → FIXED_LOCALLY | Agent | None. |

## P1 — stale, incomplete, sync and report reliability

| ID | Finding | Evidence (time, source) | Status | Owner | Next step |
|---|---|---|---|---|---|
| F-10 | **Rental line items and plannings are stale.** Published 47,065 lines and 14,861 plannings; last success 2026-12-21 06:28:40; latest attempt 2026-12-22 03:43:12 "Refresh paused (TIME_BUDGET) at plannings window starting 2026-06-16T23:12:28Z". Stage holds 47,298 lines and 9,876 of 14,871 plannings (partial). 21 Dec: lines read 29,472 of 47,298; plannings 0 of 14,925. | `Sync_Status`, `_Rental_Lines_Stage`, `_Rental_Plannings_Stage`, 03:45 NPT | UNVERIFIED (cause in code not readable) | Bridge maintainer | Apply the publish-gate rules in `scripts/booqable-sheet-bridge/bridge-invariants.mjs` to the Apps Script. |
| F-11 | **A staging tab repeats IDs: `BSSV2_STG_LINES` has 20,000 rows but 13,809 unique IDs** (3,664 IDs repeated; one ID 8 times). Points to a pagination loop or a fixed row cap. | Workbook read, 03:46 NPT | UNVERIFIED | Bridge maintainer | Check pagination stop condition and ordering in the Apps Script. |
| F-12 | **Monitor publish gate and Sync_Status disagree.** Office `Monitor_Dashboard` says BLOCKED_RECONCILIATION_IN_PROGRESS at plannings window 2025-09-19; `Sync_Status` says window 2026-06-16. Monitor shows lines "19502 / 47065" and plannings "5511 / 14861" from 13 Oct import tabs. | Office `Monitor_Dashboard` 03:41:09 + bridge `Sync_Status` | UNVERIFIED | Bridge maintainer | Point the monitor at the live stage counts. |
| F-13 | **False OK.** Dashboard says SYNC CHECK OK / ORDERS OK while `Data_Health` was last checked 2026-12-19 13:47:32 and lines/plannings are STALE. | Bridge `Dashboard`, `Data_Health`, 03:45 NPT | REPRODUCED (synthetic, `overallSyncState` test) | Bridge maintainer | Overall OK only when every source is fresh and complete. |
| F-14 | **Office daily, weekly, monthly and overview reports are stuck on BS 2083 Mangsir 7** (2026-11-23 06:00 → 11-24 06:00 NPT), last Orders sync shown 2026-11-23 21:57:47, while bridge Orders synced on 22 Dec. | Office `Report_Daily_BS` and siblings, 03:50 NPT | BLOCKED (no Apps Script source or trigger history) | Bridge maintainer | Read the report job's trigger and failure log. |
| F-15 | **VAT audit not verified.** `Report_VAT_Audit` says "Tax records: NOT INTEGRATED", "Not verified"; rows 20–24 are an unlabelled block. | Office `Report_VAT_Audit`, 03:50 NPT | BLOCKED | Babin (O-95) | Needs Booqable invoice and tax lines. |
| F-16 | **Equipment shown as empty when data is incomplete.** 14 orders have no order-owned line while line refresh is STALE; nothing marks them stale or unavailable. | `Orders` vs `Rental_Line_Items`, 03:46 NPT | REPRODUCED (synthetic, `equipmentState` test) | Bridge maintainer | Show "stale" or "unavailable", never "no equipment". |
| F-17 | **`CRM_Sync_Status` shows `booqable_rental_line_items` STALE since 2026-10-13; `CRM_Data_Quality` reports 100 missing clients from an 18 Dec 1,657-order snapshot.** | Office workbook, 03:50 NPT | UNVERIFIED | Bridge maintainer | Refresh or label the snapshot date. |
| F-18 | **Customer-ID gap reconciled: 102 vs 97.** Bridge counts 102 orders with a blank client ID = 97 cancelled (paid 0, due 0) + 2 draft (#1492, #1579) + 3 new. Office lists 97 "Canceled / Zero-Balance" + 5 "active order missing client" = 102. Same snapshot, different filters. | Bridge `Orders` + Office `Monitor_Dashboard`, 03:47–03:50 NPT | RECONCILED | Babin (O-96 labels) | Label each count with its filter. No client link invented. |

## P2 — non-critical

| ID | Finding | Evidence | Status | Owner | Next step |
|---|---|---|---|---|---|
| F-19 | `Finance_Check` row "Excluded: kept orders not in the list — Source other than Booqable (draft)" Rs 12,285, 4 orders: label reads backwards. | `Finance_Check`, 03:48 NPT | UNVERIFIED | Bridge maintainer | Reword. |
| F-20 | Dashboard tile "PAID ON THIS WEEK'S ORDERS" is lifetime paid on orders created this week, not this week's collections. | Bridge `Dashboard` formula read, 03:45 NPT | UNVERIFIED | Babin (O-96) | Rename, or add a dated-receipts tile once dated payments exist. |
| F-21 | `START_HERE` tab says "NOT CONNECTED … paste Code.gs", while the bridge is syncing. Stale setup text. | Bridge `START_HERE`, 03:45 NPT | UNVERIFIED | Bridge maintainer | Update text. |
| F-22 | App: `scripts/run-full-sync.ts` imports a module that no longer exists (old API sync removed from `main`). | `git grep`, this branch | UNVERIFIED (not run) | Agent, later | Remove or repoint in a separate change. |
| F-23 | App: `reconcile-booqable-backup.mjs` still prints fixed pricing-structure and seasonal text, and matches products by first name hit. | Code read | UNVERIFIED | Agent, later | Separate change. |
| F-24 | App: `migrationReconciliation.ts` sums a duplicated payment ID twice. | Code read | UNVERIFIED | Agent, later | Add a duplicate-ID check in a separate change. |

## Not found

- No order with a non-NPR currency, a non-2-decimal amount, or a duplicate order ID in the 1,689 orders.
- Published `Rental_Line_Items` (47,065) and `Rental_Plannings` (14,861): 0 duplicate IDs; every order-owned line and planning points at an order that exists.

## Phase 2 updates — re-read 22 Dec 2026 ~05:10 NPT (this register stays the one canonical list)

Phase 2 detail lives in `BRIDGE_2026-12-22_DISCREPANCY_REGISTER.md` (BR-03), `BRIDGE_2026-12-22_APPS_SCRIPT_RECOVERY.md` (BR-04, BR-05), `BRIDGE_2026-12-22_PRIVACY.md` (BR-06), `BRIDGE_2026-12-22_STAGING_0329.md` (BR-07) and `BRIDGE_2026-12-22_READINESS_REPORT.md` (BR-08).

### Status changes to Phase 1 rows

| ID | Was | Now | Evidence |
|---|---|---|---|
| F-01, F-02 | UNVERIFIED | **UNVERIFIED, unchanged values.** Order-level paisa rows written; deposit/adjustment source still BLOCKED. | `Orders`, 05:10 NPT; discrepancy register |
| F-03, F-04, F-05 | UNVERIFIED | **UNVERIFIED, unchanged values**, each order listed in paisa, credits never netted. | same |
| F-06 | UNVERIFIED | **CONTRADICTED by Drive:** bridge workbook, office report and all five backups are owner-only and private. The `CRM_Data_Quality` flag is stale. | Drive permissions, 05:10 NPT; privacy doc P-1 |
| F-10 | UNVERIFIED (stale) | **Refreshed live by the bridge's own overnight run**: lines 47,298 and plannings 14,925 published, both equal to the Booqable count, `Sync_Status` OK at 04:28 NPT. Not done by this work. Duplicate-ID and FK checks on the new publish **not re-run**. | `Sync_Status`, published tab row counts, 05:10 NPT |
| F-11 | UNVERIFIED | **Not re-checked** (staging tab duplicate IDs). | — |
| F-13 | UNVERIFIED | **Still present:** `Data_Health` frozen at 19 Dec 13:42 OVERALL STALE while Dashboard says OK. Rule prepared locally (BR-05). | 05:10 NPT |
| F-14 | UNVERIFIED | **Still present:** office reports still on BS 2083 Mangsir 7 (23 Nov). Cause BLOCKED on Apps Script Triggers/Executions. | 05:10 NPT |

### New findings

| ID | Sev | Finding | Evidence | Status | Owner | Next step |
|---|---|---|---|---|---|---|
| F-25 | P0 | Booqable writes **due = −paid on a cancelled order even when total > paid** (#968, #1293, #1557). Any report that treats a cancelled due as total − paid is wrong in both directions. | `Orders`, 05:10 NPT | Seen in source data; encoded in a synthetic test; the Booqable rule behind it UNVERIFIED | Babin (O-90) | Use `held_on_cancelled`, not due, for cancelled orders. |
| F-26 | P0 | **"Babin Rentals OS standalone.html" is link-shared** (anyone with the link). Contents not read. | Drive, 05:10 NPT | UNVERIFIED | Babin | Open it once; set Restricted if it holds client data. |
| F-27 | P1 | **Windowed line/planning refresh lags its cutoff by 9.1 h** while showing OK: changes after 2026-12-21T13:39:10Z were not in the 22:43Z publish. | `Sync_Status` text | UNVERIFIED | Bridge maintainer | Show the cutoff next to OK; `cutoffLagHours()`. |
| F-28 | P1 | **0329 caller outside the repo is unknown.** After the O-93 rewrite, matching bulk lines are summed only when each row carries its own `booqable_line_id`; a caller that sends them without line IDs, or with different periods, gets a 22023 for the whole batch. | Repo search: no in-app caller on `main` | UNVERIFIED | Babin (O-93) | Confirm the caller before staging. |
| F-29 | P1 | **No freshness limit per dataset**: OK means "last run finished", not "data is recent". | Dashboard vs Data_Health vs office report | FIXED_LOCALLY (reference rule) | Babin (O-97) | Set the limits. |
| F-30 | P1 | **Apps Script source, triggers and execution history unreachable** from every connector this session has. | Drive and GitHub searches | BLOCKED | Babin | Share the script read-only (APPS_SCRIPT_RECOVERY access ask). |
| F-31 | P1 | **`Rental_Line_Items` mixes order, cart and document lines.** Cart and document lines have no Order ID; document lines repeat order lines at the same prices. An equipment or income sum over the whole tab double counts. | `Rental_Line_Items` and `API_Field_Map`, 22 Dec ~05:10 NPT | REPRODUCED (tab); guard FIXED_LOCALLY (`orderLinesOnly()`); dependent formulas UNVERIFIED | Bridge maintainer | Filter owner type `orders` in every equipment/income formula once the script is readable. |
| F-32 | P1 | **Monitor reads the legacy stage tabs** (19,502 lines, 5,511 plannings), so it shows the publish gate BLOCKED while its rows say "operating normally" and 47,298 lines are published. A false block and a false OK at once. | `Monitor_Dashboard` 05:10:58 NPT; Gate 1 text | REPRODUCED (workbook) | Bridge maintainer | Point the monitor at `_Rental_*_Stage`; derive row text from `datasetFreshness()`. |
| F-33 | P1 | **Office nightly job last ran 2026-11-23 22:01 NPT** and never since. | `Report_Run_History_BS` | REPRODUCED (stopped); cause BLOCKED | Babin | Triggers and Executions view of the office script. |
| F-34 | P0 | **Bridge `Orders` lacks Booqable's deposit fields** (`deposit_in_cents` and four more), so a Due that includes an unpaid deposit looks like an unexplained gap (#1674 Rs 11,200, #1476 Rs 25,000). | `Orders` columns; Booqable order field list | REPRODUCED (fields absent); gap cause UNVERIFIED; deposit support FIXED_LOCALLY | Bridge maintainer (O-89) | Add the five deposit columns (discrepancy register, O-89). |
| F-35 | P1 | **VAT and TDS not in the bridge.** No invoice tax lines are fetched; TDS is not a Booqable field and no accounting source was found in Drive. | `Report_VAT_Audit` "NOT INTEGRATED"; Drive search | BLOCKED; nothing estimated | Babin (O-95) | Name the TDS source; allow the documents fetch. |

### Resolved in Phase 2

| Item | Result | Evidence |
|---|---|---|
| 102 vs 97 missing client IDs (21 Dec item 5) | **RECONCILED.** 97 cancelled zero-balance orders + 5 active or paid orders = 102, same source and time. | Dashboard 05:12:55 and Monitor 05:10:58 NPT |
| O-96 tile names | **Observed already renamed live** (not by this work); further label suggestions in `APPS_SCRIPT_RECOVERY.md`. | Dashboard 05:12:55 NPT |
| O-89 to O-96 | All answered 22 Dec (R-1222.5). O-97 (freshness limits) open. | `OWNER_DECISIONS.md` |
