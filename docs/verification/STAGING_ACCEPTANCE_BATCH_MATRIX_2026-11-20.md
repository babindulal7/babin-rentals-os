# Babin Rentals OS — Staging Acceptance Batch Matrix (20 Nov 2026)

**Base commit SHA:** `b555f7d63b6300e3466e6419bddce312357c7a78`  
**Staging target project:** `klhmsrunqrdxjudyhnkm`  
**Status:** **READY FOR EXECUTION UPON OWNER APPROVAL**

---

## 1. Audited Roadmap Status Summary

Following the merge of PR #251 (`e223fe2c docs(plans): reconcile T3-10, T3-11, T3-16, T3-19 to done per verification and device deferral ruling`), the 155 roadmap cards are distributed as follows:

| Roadmap State | Card Count | Notes |
|---|---|---|
| `done` / `complete` | **73** | 70 marked `done` + 3 marked `complete` |
| `acceptance_pending` | **43** | Down from 47 after PR #251 reconciled `T3-10`, `T3-11`, `T3-16`, `T3-19` |
| `todo` | **32** | Upcoming backlog tasks |
| `doing` | **6** | Active cards in progress across lanes |
| `written` | **1** | Written specification card |
| **Total** | **155** | Canonical roadmap card count |

---

## 2. Five Priority Acceptance Batches

### Batch 1: Infrastructure & Authorization (4 Cards)
* **Card IDs:** `T1-05`, `T1-17`, `T1-18`, `T0-12`
* **Focus:** Staging schema deployment, 9-role JWT auth matrix, AAL2/MFA session enforcement, Owner glossary approval gate.
* **Key Tests:**
  - Authenticated session verification for each of the 9 roles.
  - Client A vs Client B JWT data isolation.
  - Staff PIN switching without role escalation.

### Batch 2: Floor & Availability (13 Cards)
* **Card IDs:** `T2-18`, `T2-06`, `T2-13`, `T2-14`, `T2-15`, `T2-19`, `T2-20`, `T2-21`, `T2-22`, `T3-13`, `T3-17`, `T3-22`, `T3-30`
* **Focus:** Floor lifecycle transitions, GiST exclusion booking holds, turnaround buffer periods, damage evidence, consumables tracking.
* **Hardware Boundary Note:** Phase 1 accepts all desktop/manual workflows and software gates. Physical iPad, Bluetooth barcode scanner, and label printer verifications are formally deferred to Phase 2 (post-launch).

### Batch 3: Money & Accounting (10 Cards)
* **Card IDs:** `T3-02`, `T3-06`, `T3-20`, `T3-23`, `T3-24`, `T8-02`, `T8-04`, `T8-07`, `T8-08`, `T8-09`
* **Focus:** Paisa-level ledger accuracy, deposit liability isolation, late return fee tiers, staff crew payouts with immutable TDS snapshot, daily closing sign-off.
* **Paper VAT Principle:** Pre-printed paper VAT invoices remain official. App generates reference pro-forma and tracking PDFs only.

### Batch 4: Public/Portal & Cutover (10 Cards)
* **Card IDs:** `T4-08`, `T7-09`, `T7-12`, `T7-13`, `T7-14`, `T7-17`, `T9-01`, `T9-02`, `T9-07`, `T0-03`
* **Focus:** Public catalogue access for anonymous users, bot abuse rate limiting, Turnstile validation, Booqable calendar hold synchronization, repo triage.

### Batch 5: Language & Layout (6 Cards)
* **Card IDs:** `T6-04`, `T6-05`, `T6-06`, `T6-07`, `T6-08`, `T6-09`
* **Focus:** Nepali UI localization waves (Floor, Desk, Back-Office, Settings), font rendering (`Asar` / `Hind`), language persistence per user.

---

## 3. Cross-Cutting Regression Verifications

* **`T3-09` (Structured-Price Invoice Reconciliation):** Verify line totals, discount applications, and tax calculations match integer paisa rounding.
* **`T3-31` (Counter Sale Stock Movement):** Verify counter sales deduct inventory exactly once and appear correctly in daily closing ledgers.

---

## 4. Standardized Acceptance Receipt Template

For every card verified under Phase D, the following receipt must be recorded:

```markdown
### Acceptance Receipt: [CARD-ID]
- **Card ID:** [e.g. T1-05]
- **Exact Git SHA:** [e.g. b555f7d63b6300e3466e6419bddce312357c7a78]
- **Staging Project ID:** klhmsrunqrdxjudyhnkm
- **Target Environment:** Hosted Supabase Staging (PostgreSQL 17.11)
- **Roles Tested:** [e.g. Coordinator, Manager, Client A]
- **Synthetic Fixtures Used:** [e.g. BK-SYNTH-01, FX3-UNIT-01]
- **Tests Performed:**
  - Positive Test: [Action and observed outcome]
  - Negative Test: [Unauthorized action and observed refusal]
- **Expected vs Actual:** Expected: [X] | Actual: [X]
- **Phase 1 Accepted:** YES / NO
- **Phase 2 Hardware Deferred:** YES / NO
- **Status Change:** acceptance_pending -> done (or retained as acceptance_pending)
- **Reviewer:** Windows Antigravity Lead & Independent Mac Reviewer
```
