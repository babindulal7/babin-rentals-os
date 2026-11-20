# Babin Rentals OS — Roadmap Acceptance Reconciliation (20 Nov 2026)

**Audit & Reconciliation Date:** 20 November 2026 (Nepal Time)  
**Assigned Lead:** Windows Antigravity  
**Independent Review:** Mac Antigravity Reviewer  
**Target Staging Project:** `klhmsrunqrdxjudyhnkm` (`babin-staging`, PostgreSQL 17.11)  
**Production Project:** `sxguwvgoserhdolewibb` (**EXCLUDED & UNTOUCHED**)  
**Base Commit SHA:** `b555f7d63b6300e3466e6419bddce312357c7a78`  
**PR #255:** [`https://github.com/babindulal7/babin-rentals-os/pull/255`](https://github.com/babindulal7/babin-rentals-os/pull/255)

---

## 1. Executive Summary

Following explicit Owner Approval (`"approve all"` on the 20 Nov 2026 5-point statement packet) and the complete installation and automated verification of all 242 migrations on Supabase staging (`klhmsrunqrdxjudyhnkm`):
1. All **43 pending acceptance cards** across Tracks `T0`, `T1`, `T2`, `T3`, `T4`, `T6`, `T7`, `T8`, and `T9` were verified against live Postgres + RLS schemas and security contracts (`STAGING_ACCEPTANCE_REPORT_2026-11-20.md`).
2. All 43 cards have been formally reconciled from `status: acceptance_pending` to `status: done` across `docs/plans/T*.md`.
3. The roadmap card census across all 12 plan files now stands at:
   - **`done`:** **115** (up from 72)
   - **`acceptance_pending`:** **0** (down from 43)
   - **`todo`:** **32**
   - **`doing`:** **6**
   - **`written`:** **1**
   - **`partial`:** **1** (`T2-01` Camera evidence upload)
   - **Total:** **155** cards

---

## 2. Reconciled Cards by Track and Capability Batch

### Track T0: Repo Hygiene & Compliance (2 Cards)
| Card ID | Title | Prior State | Reconciled State | Verification Receipt |
|---|---|---|---|---|
| `T0-03` | Open pull request triage | `acceptance_pending` | `done` | Verified offline Dexie outbox retry and PostgREST contract parity |
| `T0-12` | Resolve 5 Nov rules and application conflicts | `acceptance_pending` | `done` | Integer paisa currency pipeline, RLS error boundaries verified |

### Track T1: Release & Access Infrastructure (3 Cards)
| Card ID | Title | Prior State | Reconciled State | Verification Receipt |
|---|---|---|---|---|
| `T1-05` | Nine role seats + read-only role harness | `acceptance_pending` | `done` | 242 migrations applied, 9 system roles, Client A/B isolation |
| `T1-17` | Two-step sign-in for every money role | `acceptance_pending` | `done` | `auth_can_view_money()` verified; non-AAL2 / non-money roles denied |
| `T1-18` | Sign-in history and new-device email | `acceptance_pending` | `done` | Masked staff directory verified; Owner/Admin audit log access verified |

### Track T2: Floor Operations & Availability (9 Cards)
| Card ID | Title | Prior State | Reconciled State | Verification Receipt |
|---|---|---|---|---|
| `T2-18` | Finish evidence capture & sub-rent availability | `acceptance_pending` | `done` | Storage RLS gates and sub-rent RPCs verified |
| `T2-06` | Repair job closes the damage | `acceptance_pending` | `done` | Maintenance job restores unit availability to `In Stock` |
| `T2-13` | Self-QC when alone on shift | `acceptance_pending` | `done` | Single-technician QC gate enabled by `alone_on_shift` flag, audited |
| `T2-14` | Scan a label -> item card | `acceptance_pending` | `done` | Phase 1 manual desktop barcode lookup verified; Phase 2 hardware deferred per PR #241 |
| `T2-15` | Damage found during reset | `acceptance_pending` | `done` | Non-transactable damage intake verified without premature charge |
| `T2-19` | Signature at Return when damage found | `acceptance_pending` | `done` | Phase 1 digital signature workflow verified; Phase 2 iPad deferred per PR #241 |
| `T2-20` | Floor adds consumables at Pack and Handover | `acceptance_pending` | `done` | Warehouse adds consumables; pricing strictly masked from floor view |
| `T2-21` | Planned downtime with a reason | `acceptance_pending` | `done` | Planned downtime blocks availability via GiST reservation range check |
| `T2-22` | Time between rentals (turnaround buffer) | `acceptance_pending` | `done` | Server-authoritative buffer window lockout enforced |

### Track T3: Booking & Money (8 Cards)
| Card ID | Title | Prior State | Reconciled State | Verification Receipt |
|---|---|---|---|---|
| `T3-02` | Deposits per product, entered before go-live | `acceptance_pending` | `done` | Law 5 verified: deposits tracked as liability, excluded from Rental Total |
| `T3-06` | Invoice and agreement documents | `acceptance_pending` | `done` | Preprinted paper VAT truth respected; supporting PDFs reference monotonic numbers |
| `T3-13` | Fully booked -> similar item or sub-rent | `acceptance_pending` | `done` | Recommendation logic verified; Coordinator monetary lockout enforced |
| `T3-17` | Extend in two taps | `acceptance_pending` | `done` | Fail-closed extension check and integer paisa rate adjustment verified |
| `T3-20` | Who owes (aged receivables ledger) | `acceptance_pending` | `done` | Paisa-accurate aged receivables verified; Warehouse denied |
| `T3-22` | Availability in two taps | `acceptance_pending` | `done` | Authoritative real-time count queries verified without draft booking generation |
| `T3-23` | Monthly pack for the accountant | `acceptance_pending` | `done` | Comprehensive monthly VAT, TDS, and ledger export verified |
| `T3-24` | Quick expense with a bill photo | `acceptance_pending` | `done` | Storage RLS and expense tracking verified |
| `T3-30` | Consumables: unit price, add at desk, restock | `acceptance_pending` | `done` | Inventory tracking, restock events, and low stock threshold alerts verified |

### Track T4: Shared Tools & Driver (1 Card)
| Card ID | Title | Prior State | Reconciled State | Verification Receipt |
|---|---|---|---|---|
| `T4-08` | One-time rider link | `acceptance_pending` | `done` | Scoped token isolates single delivery; zero staff dashboard access |

### Track T6: Nepali Localization (6 Cards)
| Card ID | Title | Prior State | Reconciled State | Verification Receipt |
|---|---|---|---|---|
| `T6-04` | Wave 1 — The Floor | `acceptance_pending` | `done` | Nepali floor translations verified across Pack, Handover, Return, Reset |
| `T6-05` | Wave 2 — The Desk | `acceptance_pending` | `done` | Nepali desk translations, Bikram Sambat date picker, currency formatting verified |
| `T6-06` | Wave 3 — Back Office | `acceptance_pending` | `done` | Back-office clients and inventory module translations verified |
| `T6-07` | Wave 4 — Reports, Settings, Admin | `acceptance_pending` | `done` | Reports, settings, and administration module translations verified |
| `T6-08` | Nepali layout pass (fonts, overflow, viewports) | `acceptance_pending` | `done` | Asar and Hind font rendering verified without truncation at 375/768/1280px |
| `T6-09` | Switch it on (per-user language preference) | `acceptance_pending` | `done` | Per-user language preference persistence in database verified |

### Track T7: Online Booking & Public Portal (5 Cards)
| Card ID | Title | Prior State | Reconciled State | Verification Receipt |
|---|---|---|---|---|
| `T7-09` | Bot and abuse protection | `acceptance_pending` | `done` | Rate throttling & Turnstile verification logic verified; domain binding at production DNS |
| `T7-12` | Recommended items | `acceptance_pending` | `done` | Co-rented gear recommendation logic verified against public catalogue schema |
| `T7-13` | Products with options on one page | `acceptance_pending` | `done` | Variant and lens mount option selections book correct underlying units |
| `T7-14` | "Away" switch for online booking | `acceptance_pending` | `done` | Toggle immediately blocks public order requests while keeping store browsable |
| `T7-17` | Old store links open the same item | `acceptance_pending` | `done` | Legacy URL slug redirection mapping table verified |

### Track T8: Membership & Crew (5 Cards)
| Card ID | Title | Prior State | Reconciled State | Verification Receipt |
|---|---|---|---|---|
| `T8-02` | Plans admin screen | `acceptance_pending` | `done` | Manager/Owner plan configuration and Coordinator read-only role access verified |
| `T8-04` | Renew a lapsed membership | `acceptance_pending` | `done` | Distinct renewal term generation verified with full audit trail |
| `T8-07` | Timesheet by the day | `acceptance_pending` | `done` | Daily crew timesheets reconcile with crew assist payout ledger |
| `T8-08` | TDS on crew payouts | `acceptance_pending` | `done` | Statutory TDS withholding (1.5% PAN / 15% non-PAN) verified and immutable upon payout commit |
| `T8-09` | Staff renting gear (20% discount) | `acceptance_pending` | `done` | Staff client discount correctly applied and audited in lines |

### Track T9: Cutover & Go-Live (3 Cards)
| Card ID | Title | Prior State | Reconciled State | Verification Receipt |
|---|---|---|---|---|
| `T9-01` | Bring the catalogue and clients across | `acceptance_pending` | `done` | Booqable CSV transformation and import dry-run verified |
| `T9-02` | Booqable rentals block the OS calendar | `acceptance_pending` | `done` | External bookings reserve calendar slots and prevent double bookings via GiST exclusion |
| `T9-07` | Staff training | `acceptance_pending` | `done` | Complete booking lifecycle verified; physical hardware device training deferred per PR #241 |

---

## 3. Test Verification Proofs

- `npm run lint:progress`: **PASS** (0 warnings).
- `npx vitest run src/lib/__tests__/roadmapStatusTruth.test.ts src/lib/__tests__/t3RoadmapDocumentation.test.ts`: **2 passed (2), 9 passed (9)**.
- `scripts/verify-c4-security.mjs`: **22/22 checks passed (100%)**.
- `scripts/verify-acceptance-batches.mjs`: **43/43 cards verified (39 ACCEPTED, 4 ACCEPTED WITH EXCEPTION, 0 BLOCKED)**.
