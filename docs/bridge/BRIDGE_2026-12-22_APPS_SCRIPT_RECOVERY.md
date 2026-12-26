# BR-04 and BR-05 — Apps Script recovery and dashboard integrity — 22 December 2026

## BR-04 status: BLOCKED on the Apps Script source

**Searched (read-only), Phase 1 and Phase 2:**
- Google Drive with the Drive connector: files of type Apps Script; files named or containing `Code.gs`, `UrlFetchApp`, `BSSV4`, "bridge". Nothing found. The bridge script is bound to the workbook "Babin Rentals — Booqable ChatGPT Bridge", and a bound script is not a Drive file, so Drive search cannot list it.
- GitHub: code search across this session's access reaches only `babindulal7/babin-rentals-os`; no Apps Script there (`git ls-files` has no `.gs`, `appsscript.json` or `.clasp.json`).
- No Apps Script API connector, and no Booqable connector, is available to this session.

**Not inspected, because of that:** the script's code, its time-driven triggers, execution history, quota use, lock handling, the Booqable endpoints and filters it calls, its pagination and its retry/backoff.

### Access ask for Babin (read-only, pick one)

1. **Best:** in the bridge workbook open **Extensions → Apps Script**, then copy every file (`Code.gs` and the rest, plus `appsscript.json` from Project Settings → "Show appsscript.json") into a new **private** GitHub repository, and add that repository to this project. Remove any API token or key from the copy first, or confirm the script reads it from Script Properties (N-8: a token is never committed or pasted to me).
2. **Or:** share the same files as a private Google Doc or text files in Drive with your own account only, and tell me the name.
3. **Also useful, either way:** a screenshot or copy of the **Triggers** page and of **Executions** filtered to "Failed" for the last 14 days. These show why the office report stopped on 23 Nov.

Nothing in the live script, triggers or deployment is changed by any of these.

### Why the three outputs stopped (what the workbook alone shows)

| Output | Last good | Now (22 Dec ~05:10 NPT) | Most likely cause | Status |
|---|---|---|---|---|
| Rental_Line_Items | 21 Dec 06:28 NPT (47,065 rows) | **Refreshed by the bridge's own run at 04:28 NPT: 47,298 rows = Booqable count; `Sync_Status` OK** | The windowed refresh finished on its own overnight. | Resolved live by the bridge, not by this work. Duplicate-ID and order-FK checks on the new publish **not re-run**. |
| Rental_Plannings | 21 Dec (14,861 rows) | **14,925 rows = Booqable count, OK** | Same run. | Same as above. |
| Line/planning window | — | Read "in time windows up to cutoff 2026-12-21T13:39:10Z", published ~22:43Z: **lag 9.1 h** | A windowed scan: records changed after the cutoff wait for the next window while the status says OK. | UNVERIFIED. `cutoffLagHours()` measures it. |
| Office Report_Daily_BS (and weekly, monthly, overview) | BS 2083 Mangsir 7 (23 Nov 06:00 → 24 Nov 06:00 NPT), last Orders sync shown 23 Nov 21:57:47 | **Still stuck on 23 Nov** | The office workbook is a separate file. Its refresh is either a trigger in its own bound script that stopped, or an import from the bridge that fails. Cannot tell without the Triggers/Executions view. | BLOCKED on access above. |
| Data_Health | 19 Dec 13:42 | **Still frozen, OVERALL STALE**, while Dashboard says ORDERS OK | Its refresh is not tied to the Orders sync. | UNVERIFIED; see BR-05. |

### Repairs prepared locally (reference code, not deployed)

All in `scripts/booqable-sheet-bridge/bridge-invariants.mjs`, tested in `bridge-invariants.test.mjs` and `bridge-phase2.test.mjs` (`npm run test:bridge`, 27 tests). The live Apps Script can adopt the same rules once its source is available.

| Need | Function | Test |
|---|---|---|
| Checkpoint recovery: the cursor moves only after a complete, error-free window | `nextCheckpoint()` | interrupted-sync test (BR-07) |
| Idempotency: a replayed page changes nothing; a newer `updated_at` wins; archived rows kept | `mergePage()` | replay and duplicate-row tests |
| Duplicate prevention before publish: no blank ID, no repeated ID, unique IDs = source count, every order/product reference exists | `publishEligibility()` | Phase 1 tests and BR-07 test |
| Failed-sync alerts: newest attempt failed, success older than the limit, run past its time budget (dead lock). Same input gives the same alert keys, so a trigger can evaluate it every time without sending duplicates | `syncAlerts()` | BR-04 alert test |
| Window lag | `cutoffLagHours()` | 9.1 h test |

## BR-05 — dashboard integrity

**Evidence of false OK (22 Dec ~05:10 NPT):** the Dashboard and `Sync_Status` say OK for Orders, lines and plannings, while `Data_Health` still says OVERALL STALE from 19 Dec and the office reports are on 23 Nov. Each tab reports its own run only; nothing ties a summary to the freshness of what it depends on (Phase 1 F-13).

**Rule prepared (`datasetFreshness()` and `dashboardHealth()`):**
- Each dataset carries **last successful sync, last attempt, source count, destination count, discrepancy count** and age in hours.
- States, checked in this order: **FAILED** (newest attempt failed) · **UNKNOWN** (no success, or a count missing) · **PARTIAL** (destination below source) · **UNRECONCILED** (counts differ, or discrepancies open) · **STALE** (older than its limit) · **OK**.
- A dataset is shown OK only when it **and every dataset it depends on** are OK; otherwise it shows **DEPENDENCY_NOT_OK** and names the blocker.
- The overall line is **HEALTHY** only when every dataset is OK. There is no unconditional OK or VERIFIED.
- The test feeds the 22 Dec shape (Orders fresh, Data_Health 19 Dec, office report 23 Nov) and gets **NOT HEALTHY**, with the Dashboard row shown as DEPENDENCY_NOT_OK.

**Owner choice, not decided here:** the freshness limit per dataset (the test uses 6 h for syncs and 26 h for the daily report as examples only). This is a business setting; it is listed for Babin in the readiness report.

## Phase 2 continuation (22 Dec, after the owner answers)

### Office report stall, narrowed (read 22 Dec ~05:10 NPT)

The office workbook's `Report_Run_History_BS` shows a nightly run at about 22:00 NPT every day up to **2026-11-23 22:01 NPT (2083 Mangsir 7)** and **no run since**. The reports were not left on an old period by a timezone or cache error; the job simply stopped running. Why (trigger deleted or disabled, repeated failure, quota, or authorisation lapse) shows only in the office script's **Triggers** and **Executions** pages. **Status: BLOCKED** on access item 3 above, for the office workbook's script as well as the bridge's.

### F-32 — the monitor reads the old stage tabs (false block and false OK at once)

`Monitor_Dashboard` counts the legacy `_Lines_Import_Stage` (19,502 rows) and `_Plannings_Import_Stage` (5,511 rows), not the current `_Rental_Lines_Stage` (47,298). It therefore shows the publish gate as `BLOCKED_VALIDATION_FAILURE`, while the same panel's lines and plannings rows say "None — operating normally", and Gate 1 reports 47,298 lines published (cutoff 2026-12-21T13:39:10Z, published 04:28 NPT). **REPRODUCED from the workbook.** Fix for the live script: point the monitor at `_Rental_Lines_Stage` / `_Rental_Plannings_Stage`, and derive every row's message from `datasetFreshness()` so "operating normally" can only appear when the row's state is OK. The legacy `BSSV*` and `_*_Import_Stage` tabs should be marked legacy (not deleted) so no formula reads them by mistake.

### F-31 — Rental_Line_Items mixes order, cart and document lines

The published `Rental_Line_Items` tab holds Booqable lines of three owner types: orders, carts and documents. Cart and document lines have a blank `Order ID`, and document (invoice/quote) lines repeat the order's lines at the same prices. Any equipment count, use or income sum taken over the whole tab would double count. **REPRODUCED from the tab.** Local guard: `orderLinesOnly()` keeps owner type `orders` with an order ID and reports what it dropped by type (test "F-31"). Whether `Equipment_Use_And_Income` and `Equipment_Metrics` already filter by owner type is **UNVERIFIED**, because their formulas live in the script.

### O-95 — VAT and TDS (approved: fetch now, never estimate)

- **VAT.** The office `Report_VAT_Audit` says "Tax records NOT INTEGRATED" (snapshot 23 Nov 21:57:47 NPT), every VAT figure "Not verified". The bridge fetches document **lines**, with no tax amounts, and no document header with tax totals. The source is Booqable's documents (invoices) with their tax lines. Fetching them needs a change to the live script (or Booqable read access for this session), so VAT is **BLOCKED**. Nothing was estimated, and 13% was never added to a tax-inclusive total.
- **TDS.** Booqable does not record TDS withheld by a client. A Drive search found no accounting file, TDS register or IRD certificate. The source is whatever your accountant keeps: the accounting system's TDS receivable ledger, or the TDS certificates clients issue (checkable on the IRD portal). **Question for Babin:** which accounting system or file holds TDS? Until then TDS is **BLOCKED**.

### O-96 — report tile names (approved: rename to say what they count)

Observed live at 05:12 NPT: the Dashboard's two tiles **already read** "LIFETIME PAID ON ORDERS CREATED THIS WEEK (NOT CASH COLLECTED)" and "ORDERS WITHOUT CUSTOMER ID · ALL STATUSES". Someone renamed them in the live workbook before this check; it was not this session. Remaining label changes for whoever edits the script (the app's own screens say "client", never "customer"; these are Booqable sheet labels):

| Where | Now | Suggested |
|---|---|---|
| Dashboard "SYNC CHECK OK", "FRESH: all 6" | Says OK while `Data_Health` is stale and the office report stopped on 23 Nov | Use `dashboardHealth()`: "HEALTHY" only when every dataset and its dependencies are OK; otherwise "NOT HEALTHY: <dataset> <state>" |
| `Monitor_Dashboard` stage rows "None — operating normally" | Shown beside a blocked publish gate | The row's own state: OK, STALE, PARTIAL, UNRECONCILED or FAILED, with source and destination counts |
| Monitor issue register "missing customer" (97) | Counts cancelled orders with no balance only | "Cancelled, zero balance, no client ID (97)" beside "Active or paid, no client ID (5)" |

### 102 vs 97 missing client IDs — RECONCILED

Same `Orders` source, read 05:10–05:12 NPT: the Dashboard's 102 counts every order without a client ID. The monitor's 97 counts only the cancelled orders with no balance. The other **5** are active or paid orders without a client ID. 97 + 5 = 102. No client link was invented; the 5 need a person to attach the right client in Booqable.
