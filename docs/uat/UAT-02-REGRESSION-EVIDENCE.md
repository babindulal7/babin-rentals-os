# UAT-02-REGRESSION-EVIDENCE — Mandatory 18-Group Verification Ledger

**Task:** `UAT-02` — Regression Evidence Tracker  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Honesty Rule:** **NO group may be marked `PASS` without linked, exact-SHA execution evidence.** Current status across all 18 groups reflects that Phase C implementation and RC24 candidate verification have **not yet completed**.

---

## 1. Mandatory Regression Groups (`REG-UAT-01` – `REG-UAT-18`)

| ID | Required Verification Group | Decisions Covered | Target Proof Layers | Status | Candidate SHA | Evidence Link / Notes |
|---|---|---|---|---|---|---|
| **REG-UAT-01** | Payment recording across all nine roles | `DEC-UAT2-1` | Unit + PGlite + Staging 9-role | `PENDING IMPL.` | — | O/A/M/C/Acc ALLOW; WH/Tech/Driver/Client DENY; no reversal/release implied |
| **REG-UAT-02** | Soft handover gate & mandatory audit reason | `DEC-UAT2-2` | PGlite + UI + Audit query | `PENDING RC24` | — | `R-06` warns, requires named reason, logs identity/timestamp/amounts; 0 Rs to floor |
| **REG-UAT-03** | Financial approval limit boundaries | `DEC-UAT2-3` | Unit + PGlite + PG17 | `PENDING IMPL.` | — | Inclusive max: Coord `5k`/`5,000.01`, Acc `10k`/`10,000.01`, Mgr `25k`/`25,000.01`, Admin `50k`/`50,000.01`, Owner unlimited |
| **REG-UAT-04** | Self-approval rejection | `DEC-UAT2-3`, `DEC-UAT2-4` | PGlite + PG17 + API | `PENDING IMPL.` | — | Reversal & deposit release reject `requester = approver` **even for Owner!** |
| **REG-UAT-05** | Duplicate & split-transaction abuse | `DEC-UAT2-3`, `DEC-UAT2-7` | PGlite + PG17 race | `PENDING IMPL.` | — | Duplicate `client_uuid` returns existing row; splitting Rs 40k into 2×Rs 20k on same payment/deposit escalates properly |
| **REG-UAT-06** | Purchase threshold & sole-Owner exception | `DEC-UAT2-4` | Unit + PGlite + PG17 | `PENDING IMPL.` | — | Test `49,999.99`, `50,000.00`, `50,000.01`, `NULL`; Admin denied; sole-active-Owner concurrency safe; exception NOT on reversals/deposits |
| **REG-UAT-07** | Settings key-level authorization | `DEC-UAT2-5` | PGlite + API probe | `PENDING IMPL.` | — | Admin ALLOW on `operationalDayStart` & `rentalIntelligenceEnabled`; DENY on `managerApprovalsToOwner`, `paymentHoldEnabled`, money keys, approval limits, unknown keys |
| **REG-UAT-08** | Audit configuration restrictions | `DEC-UAT2-6` | PGlite + API probe | `PENDING IMPL.` | — | `audit_settings` UPDATE Owner-only (Admin/Manager DENY); `audit_events` SELECT O/A/M (Accounts DENY per `R-1212.14`) |
| **REG-UAT-09** | Spoofed approver identity rejection | `DEC-UAT2-6` | PGlite + API probe | `PENDING IMPL.` | — | Setting `approved_by != auth_user_id()` rejected on purchase, damage & financial approvals; server stamps `approved_at` |
| **REG-UAT-10** | Direct deposit mutation rejection | `DEC-UAT2-7` | PGlite + API probe | `PENDING IMPL.` | — | Direct `UPDATE security_deposits` lowering `held_amount`/`pending_amount` outside movement workflow rejected; no negative balance |
| **REG-UAT-11** | Deposit release concurrency | `DEC-UAT2-3`, `DEC-UAT2-7` | Real PG17 concurrent | `PENDING IMPL.` | — | Two simultaneous release requests against same deposit: exactly one succeeds, zero over-release |
| **REG-UAT-12** | Password & login protection | `DEC-UAT2-8` | Unit + Edge Fn + Staging Auth | `PENDING IMPL.` | — | 8-char + 4-class accepted, 7-char / weak rejected, 5 fails → 30-min server lockout, no enumeration, rate-limited, no secret logs |
| **REG-UAT-13** | Role-specific landing routes | `DEC-UAT2-9` | Unit + Browser E2E | `PENDING IMPL.` | — | 7 staff → `/today`, `Driver` → `/operations`, `Client` → `/rentals`; login/refresh/recovery/deep-link/role-change tested |
| **REG-UAT-14** | Cancellation billing & VAT | `O-87` | PGlite + Unit + UI | `PENDING IMPL.` | — | Draft reused, 1 `"Cancellation fee"` line + VAT, no-fee/no-draft/issued/voided/repeat/concurrent edge cases |
| **REG-UAT-15** | Advance payment & refund reconciliation | `O-87`, `DEC-UAT2-3` | PGlite + Unit | `PENDING IMPL.` | — | Partial advance (payable remains), advance > fee (refund routed via `DEC-UAT2-3`), immutable payment history preserved |
| **REG-UAT-16** | Database/frontend pricing parity | `O-88` | Parity harness (TS vs PG) | `PENDING IMPL.` | — | **0 paisa variance** vs `pricingStructures.ts`: daily/weekly/tiers/free pickup & return days/partial days/qty/amend/extend/cancel |
| **REG-UAT-17** | Money-blind role financial leakage | Law 6, `O-88` | DOM + Network + API + Logs | `PENDING IMPL.` | — | Zero `Rs`/`NPR`/rates/totals in UI, JSON responses, errors, or logs for `Warehouse`/`Technician`/`Driver`/`Client` |
| **REG-UAT-18** | Migration & recovery verification | `DEC-UAT2-10` | PG17 rehearsal + off-machine restore | `PARTIAL (local backup PASS)` | — | `DB-READINESS-01` local PG17 drill PASS (`2026-12-25`); **off-machine restore, RC24 manifest & staging rehearsal OPEN** |

---

## 2. Canonical Release Gate Receipt (Attach Exact RC24 + Repair SHA When Run)

- **RC24 SHA:** `PENDING`
- **Post-UAT-02 Repair SHA:** `PENDING`
- **`npm run gates` (`18/18`):** `PENDING`
- **Hosted `Standard CI`:** `PENDING`
- **PG17 Rehearsal & Race Probes:** `PENDING`
