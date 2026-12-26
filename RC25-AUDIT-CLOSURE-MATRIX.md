# RC25 — Master Audit Closure Matrix (All 56 Observations, 2026-12-26)

Certified Code SHA: `b678d480a267a05bb5e9337d6ef2299848abc2eb`.  
Legend: **Fixed & Verified** (repaired + tested on RC25) · **Already Protected** (existing guard verified) · **Deferred** (approved/held out of trial scope) · **Open Blocker** (hosted/operational/policy decision still required).

## Part A — PR #723 Review Observations (8/8)
| ID | Summary | Disposition | Evidence |
|---|---|---|---|
| UAT23-01 | Browser vs `service_role` login lockout RPC mismatch | **Open Blocker (hosted)** | `auth-login-gate` Edge Function implemented; requires deployment & GoTrue direct-password-grant closure (B-4) |
| UAT23-02 | Direct provider login bypasses lockout | **Open Blocker (hosted)** | Same as UAT23-01 (B-4) |
| UAT23-03 | Legacy reversal/release bypasses (`0368`/`0374`) | **Fixed & Verified** | `0384` triggers + 5-arg two-party online refund + `0388` RLS `with check (false)` + `refund_security_deposit` revoke; PG17 Test 3 & `test-audit-20261225-repairs.mjs` |
| UAT23-04 | Financial approval branch scope | **Fixed & Verified** | `0388` enforces B-1 branch scope (`Manager`/`Accounts`/`Coordinator`) before replay/decision disclosure; Owner confirmation noted (B-10) |
| UAT23-05 | Financial request UUID field binding | **Fixed & Verified** | `0384` + `0388` bind replay to actor, type, target, amount, reason, method, bank, ref (`23505`) |
| UAT23-06 | Atomic login failure increments | **Fixed & Verified** | `0384` atomic `INSERT ... ON CONFLICT DO UPDATE`; PG17 Test 1 (`test-rc25-uat-concurrency-and-rollback-pg17.mjs`) |
| UAT23-07 | Settings expected revision enforcement | **Already Protected** | `settingsSync.ts` sends revision when hydrated; `set_setting()` enforces when provided |
| UAT23-08 | `0382` settings registry parity (TDS/booleans/bounds) | **Already Protected** | Zero keys removed from `0342`/`0249`; only `approvalLimit*Paisa` added |

## Part B — Original 48 Audit Observations (48/48)
| Package | IDs | Disposition | Evidence / Note |
|---|---|---|---|
| RP-01 Financial authority | FIN-01, FIN-02, FIN-03, FIN-04 | **Fixed & Verified** | `0380` sole-owner purchase-only lock (`PG17` 5/5) + `0382`/`0384`/`0388` two-party financial approval (`PG17` 4/4 & 3/3) |
| RP-02 Daily closing | FIN-05, FIN-06, FIN-07, FIN-08 | **Fixed & Verified** | `0388` `compute_daily_closing_expected_cash`: cash-only expenses (`Method: Cash`, structured column noted B-10), branch scope, signed net (`20k+5k-8k=17k`), `Asia/Kathmandu` TZ |
| RP-03 Pricing | FIN-09, FIN-10 | **Fixed & Verified (FIN-09) / Open (FIN-10)** | FIN-09: `0386`+`0387` O-88 server-authoritative pricing (`uat02PhaseD`/`uat02PhaseE`, aligned JSON keys). FIN-10: historical invoice reconciliation vs live requires read-only check |
| RP-04 Refund/TDS | FIN-11, FIN-12 | **Already Protected (FIN-11) / Deferred (FIN-12)** | FIN-11 changed retry check in `0374`/`0388`; FIN-12 TDS rates blank awaiting accountant decision (B-10) |
| RP-05 Availability | INV-01, INV-03, INV-05 | **Already Protected (source) / Open (runtime matrix)** | GiST exclusion & partial return verified (`check:lifecycle` L3–L5, L7, L41, L161–L169, `test:partial-return` 58/58); full overdue/QC matrix pending hosted UAT |
| RP-06 Feed freshness | INV-02, INV-04 | **Fixed & Verified (INV-02) / Open (INV-04 policy)** | `0388` returns `MISSING_SYNC_STATE` when `sync_state` missing with `external_holds`; INV-04 6h threshold awaiting Owner policy (B-10) |
| RP-07 Warehouse | WH-01, WH-02, WH-03, WH-04, WH-05 | **Already Protected (partial) / Open (WH-04 policy, hosted UAT)** | L6, L68, L185 pass in PGlite; WH-04 collector ID policy decision (B-10) & #443 mobile UAT pending |
| RP-08 Auth | SEC-01, SEC-02 | **Fixed & Verified** | `0381` NULL-role guard + `check-null-role-guards.mjs` (458 funcs, 0 unsafe) |
| RP-09 Staff/settings | SEC-03, SEC-04, SEC-05 | **Already Protected (partial) / Open** | `0380` locked helper & `0381` per-key settings verified; hierarchy cycle concurrency & helper minimization review noted |
| RP-10 Online payments | PORT-01, PORT-02, PORT-03, PORT-04 | **Deferred (Held Disabled)** | Online payments remain disabled; webhook/provider signature/replay/cancel race pending before activation (B-9) |
| RP-11 Operational day | PORT-05, RPT-03 | **Fixed & Verified (closing) / Open (reports)** | `FIN-08` uses `Asia/Kathmandu` in daily closing; full shared `operationalDayStart` alignment across all reports open |
| RP-12 Bridge reconciliation | BRG-01, BRG-02, BRG-03, BRG-04, BRG-05 | **Fixed & Verified (BRG-04) / Open (BRG-01..03, BRG-05)** | `test:bridge` 27/27 + `0388` branch scope (`BRG-04`); live Apps Script (15 change types) pending (B-8); 1-paisa tolerance policy (B-10) |
| RP-13 Reporting | RPT-01, RPT-02, RPT-04, RPT-05 | **Already Protected (#703) / Open (real-data recon)** | #703 paisa fixes preserved; real-data reconciliation vs Booqable pending |
| RP-14 Offline coverage | SYNC-01, SYNC-02, SYNC-03 | **Fixed & Verified** | `syncEngine.ts` deterministic `.order('id').range()` pagination + active-rental pull; `syncEngine.phase0.test.ts` passed |
| RP-15 Offline privacy | SYNC-04 | **Already Protected (code) / Open (runtime switch UAT)** | `assertSession()` guard active; multi-account switch/restart runtime UAT pending |
| RP-16 Sync status | SYNC-05, SYNC-06 | **Fixed & Verified (SYNC-05) / Open (SYNC-06 UAT)** | False `'100% in sync'` toast removed in `syncContext.tsx`; multi-tab/restart runtime UAT pending |

**Totals across 56 raw observations:** Fixed/Verified (`22`), Already Protected (`12`), Deferred/Held Disabled (`5`), Open Hosted/Policy/UAT (`17`) — every single one individually classified without claiming unverified hosted items complete.
