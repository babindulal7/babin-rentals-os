# UAT-02-APPROVED-OWNER-DECISIONS — Canonical Record (12/12 Approved)

**Project:** Babin Rentals OS  
**Owner:** Babin Dulal  
**Approval Date:** 2026-12-25 (Kathmandu, NPT)  
**Decision Status:** **12 / 12 APPROVED** (`RULINGS-2026-12-25.md`)  
**Implementation Status:** **PENDING** *(Phase C starts only after active RC24 verification finishes and integration coordinator confirms the isolated repair baseline)*  
**Production Status:** **HOLD**  
**Milestones:** Internal trial `2026-12-31` · Cutover target (Day X) `2027-01-31` · Public launch `2027-02-18`

---

## 1. Quick-Reference Approval Index

| # | Decision ID | Ruling Ref | Approved Choice | Current State |
|---|---|---|---|---|
| 1 | `DEC-UAT2-1` | `R-1225.1` | **Option A** — `payment.record` = 5 roles (O/A/M/C/Acc) | Pending impl. |
| 2 | `DEC-UAT2-2` | `R-1225.2` | **Option A** — Preserve `R-06` soft handover gate | Pending doc sync |
| 3 | `DEC-UAT2-3` | `R-1225.3` | **Option B** — Delegated per-tx limits (NPR 50k/25k/10k/5k; Owner unlimited; no self-approval) | Pending impl. *(keep `0330` stricter fallback until verified!)* |
| 4 | `DEC-UAT2-4` | `R-1225.4` | **Option A** — `purchase.approve` Manager `< NPR 50,000` (`5,000,000` paisa), Owner `≥ NPR 50,000`, Admin excluded, sole-active-Owner purchase self-approval preserved | Pending impl. |
| 5 | `DEC-UAT2-5` | `R-1225.5` | **Option A** — Per-key `set_setting()` authorization; unclassified/sensitive keys fail closed to Owner-only | Pending impl. |
| 6 | `DEC-UAT2-6` | `R-1225.6` | **Option A + A** — `audit_settings` Owner-only (Accounts still excluded from viewing) + DB-enforced `approved_by` actor identity | Pending impl. |
| 7 | `DEC-UAT2-7` | `R-1225.7` | **Option A** — Block direct `security_deposits` balance edits; route via authorized workflows honoring `DEC-UAT2-3` | Pending impl. *(keep `0330` stricter fallback until verified!)* |
| 8 | `DEC-UAT2-8` | `R-1225.8` | **Approved** — 8 chars, upper+lower+digit+symbol, no periodic expiry, 5 failed attempts → 30-min server-enforced lockout | Pending impl. + hosted Auth verify |
| 9 | `DEC-UAT2-9` | `R-1225.9` | **Option B** — Staff → `/today`, **`Driver` → `/operations`**, **`Client` → `/rentals`** (single authority) | Pending impl. |
| 10 | `DEC-UAT2-10` | `R-1225.10` | **Option A** — Conditional staging migration auth (13 mandatory prerequisites; exact reconciled RC24 manifest only) | Prerequisites open |
| 11 | `O-87` (`MR-1`) | `R-1225.11` | **Option A** — Cancellation fee on existing Draft invoice + approved VAT + advance reconciliation | Pending impl. |
| 12 | `O-88` (`MR-2`) | `R-1225.12` | **Option A** — Universal server-side pricing engine in Postgres matching `pricingStructures.ts` | Pending impl. |

---

## 2. Approved Per-Transaction Financial Limits (`DEC-UAT2-3` — Inclusive Max)

| Role | Payment Reversal (NPR) | Deposit Release (NPR) | Self-Approval Allowed? |
|---|---:|---:|---|
| **Owner** | Unlimited | Unlimited | **NO** |
| **Admin** | `50,000` (`5,000,000` paisa) | `50,000` (`5,000,000` paisa) | **NO** |
| **Manager** | `25,000` (`2,500,000` paisa) | `25,000` (`2,500,000` paisa) | **NO** |
| **Accounts** | `10,000` (`1,000,000` paisa) | `10,000` (`1,000,000` paisa) | **NO** |
| **Coordinator** | `5,000` (`500,000` paisa) | `5,000` (`500,000` paisa) | **NO** |
| **Warehouse** | Not authorized | Not authorized | — |
| **Technician** | Not authorized | Not authorized | — |
| **Driver** | Not authorized | Not authorized | — |
| **Client** | Not authorized | Not authorized | — |

**Mandatory Controls:**
- Requester and approver must be **two distinct authenticated identities** (Owner unlimited authority does **not** override self-approval prohibition).
- Sole-active-Owner self-approval exception applies **exclusively to `purchase.approve` (`DEC-UAT2-4`)** — **never** to payment reversals or deposit releases.
- Limits are Owner-controlled settings, enforced in Postgres (integer paisa), with split-transaction circumvention prevention and **no unapproved daily/monthly limits** invented.
- Existing stricter Owner-only policy (`O-86` / `R-1220.5` / `0330`) remains active **until** delegated approval is implemented and verified.

---

## 3. Approved Purchase Approval Matrix (`DEC-UAT2-4`)

| Role | Authority |
|---|---|
| **Manager** | `< NPR 50,000` (`< 5,000,000` paisa) |
| **Owner** | `≥ NPR 50,000` (`≥ 5,000,000` paisa) + existing Owner authority + sole-active-Owner purchase self-approval exception |
| **Admin** | **Not authorized** (preserved on both purchase & damage approvals) |
| **All other roles** | **Not authorized** |

Required boundary tests: `NPR 49,999.99`, `NPR 50,000.00`, `NPR 50,000.01`, and `NULL` (escalates to Owner).

---

## 4. Approved Authentication Policy (`DEC-UAT2-8`)

| Control | Approved Value |
|---|---|
| Minimum password length | `8` characters |
| Uppercase / lowercase / number / symbol | All 4 required |
| Mandatory periodic expiry | **None** *(remove stale 90-day copy)* |
| Failed login threshold | `5` attempts |
| Temporary lockout | `30` minutes |

Server-enforced, rate-limited against lockout DoS, no account enumeration, no browser-only counters, no secret/OTP/password logging. Hosted Auth changes are separately controlled; production remains on **HOLD**.

---

## 5. Approved Conditional Staging Prerequisites (`DEC-UAT2-10`)

- [ ] `DB-READINESS-01` recovery verification completed *(see note on off-machine copy in `UAT-02-FINAL-READINESS.md`)*
- [ ] Portable off-machine backup recovery demonstrated
- [ ] RC24 exact candidate SHA identified
- [ ] All 18 canonical verification gates pass on exact SHA
- [ ] Required hosted CI passes on exact SHA
- [ ] Migration inventory and applied history reconciled
- [ ] Historical migration checksum discrepancies resolved
- [ ] Migration ordering and dependencies verified
- [ ] Isolated PostgreSQL 17 migration rehearsal passes
- [ ] Independent security review passes
- [ ] Recovery procedures verified
- [ ] Fresh staging backup created and verified
- [ ] Staging target identity (`klhmsrunqrdxjudyhnkm`) confirmed before execution

---

## 6. Explicit Boundary & Non-Interference Notice

Policy approval does **not** authorize production deployment, production DB changes, Booqable edits, backup deletion, force pushes, PR merges, starting RC25, or interrupting RC24 verification. See [`RULINGS-2026-12-25.md`](../../RULINGS-2026-12-25.md) for the authoritative root record.
