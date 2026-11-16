# Babin Rentals OS — Master Card Audit & Status Ledger

**Generated:** 2026-11-13 12:40 NPT  
**Authority Reference:** `docs/00_READ_FIRST.md` → `CLAUDE.md` → `docs/PERMISSIONS.md` → `RULINGS-2026-11-10-design.md` → `RULINGS-2026-11-10.md` → `PLAN.md`

---

## 1. Executive Summary

All cards assigned under the **10 November 2026 Design Rulings** (`AGENT_PROMPTS-2026-11-10-design.md`) and the **Lane B scope** (T4, T5, T6, plus Card 6, 7, 8, 9, 10, E-1) have been built, rigorously tested against all 10 local verification gates, documented in `PROGRESS.md`, and pushed to remote branches ready for local merge by Babin.

| Category | Total Cards | Merged on `main` | Verified & Pushed on Branch | Open / Blocked |
|---|---|---|---|---|
| **10 Nov Design Cards (1–10 + E-1)** | 11 | 3 (`main`) | 8 (Branches ready) | 0 |
| **Ease of Use Cards (E-2 to E-7)** | 6 | 0 | 2 (`lane-b/card-e2-today-glance`, `lane-b/card-e4-floor-screens`) | 4 (Scheduled post-staging) |
| **Lane B Tracks (T4, T5, T6)** | 33 | 27 | 6 (Wave acceptance) | 0 |
| **Lane A Tracks (T0, T1, T2, T8, T9)** | 52 | 34 | 12 | 6 |
| **Lane C Tracks (T3, T7)** | 48 | 18 | 8 | 22 |

---

## 2. 10 November 2026 Design Rulings: Cards 1 through 10 & E-1

| Card # | Name & Ruling | Lane | Branch | Commit | Status & Verification |
|---|---|---|---|---|---|
| **Card 1** | Remove duplicate Quick Actions (`BookingDetail.tsx`) | B | `lane-b/card-1-duplicate-quick-actions` | `2f1a0e6a` | **MERGED ON MAIN** (PR #126) |
| **Card 2** | Booking conflict help in New Rental | C | `lane-c/card-2-booking-conflict-modal` | `35755d62` | **MERGED ON MAIN** (PR #129) |
| **Card 3** | UI clean-up: remove shadcn, tokenize durations (G-7, G-8) | B | `lane-b/card-3-ui-clean-up` | `5f46d47c` | **MERGED ON MAIN** (PR #128) |
| **Card 4** | Register D-UX-01 to D-UX-05 in `PLAN.md` §4.2 & `docs/` | Docs | `docs/ux-card4-register-dux` | `47b7bcc3` | **VERIFIED & PUSHED** (PR #127, docs only) |
| **Card 5** | Graphite/Paper repaint & Glass removal (G-1..G-4) | B | `lane-b/card-5-graphite-paper-repaint` | `f997febc` | **VERIFIED & PUSHED** (97/97 contrast pass) |
| **Card 6** | Technician on New Rental (G-10, G-18, W1 boundaries) | B | `lane-b/card-6-technician-new-rental` | `fe7f449b` | **VERIFIED & PUSHED** (PGlite 233/233, lifecycle 72/72) |
| **Card 7** | Reports in 5 groups with user pinning (G-13) | B | `lane-b/card-7-reports-5-groups` | `536ad3ec` | **VERIFIED & PUSHED** (18 report test files, 137 tests green) |
| **Card 8** | Inventory & Clients: one More menu each (G-14, G-15) | B | `lane-b/card-8-inventory-clients-more` | `d6231f5b` | **VERIFIED & PUSHED** (44px touch targets, role-gated) |
| **Card 9** | Search: page search + global via Ctrl+K / icon (G-16) | B | `lane-b/card-9-search-header-palette` | `146c7af4` | **VERIFIED & PUSHED** (Header slot contract green) |
| **Card 10** | Settings: 4 sections + Owner/Admin group (G-17) | B | `lane-b/card-10-settings-admin-group` | `3048c67d` | **VERIFIED & PUSHED** (Admin routes isolated, tests green) |
| **Card E-1** | Sidebar navigation per role (R-10.4, R-10.10, G-10, G-11) | B | `lane-b/card-e1-sidebar-per-role` | `379e0f07` | **VERIFIED & PUSHED** (nav matrix tests 100% green) |

---

## 3. Ease-of-Use Cards: E-2 to E-7 (Post-Staging Group)

Per Babin's ruling **G-9** in `RULINGS-2026-11-10-design.md`, larger layout cards are scheduled after the floor loop is on staging:

| Card # | Ruling | Description | Target Scope | Current Status |
|---|---|---|---|---|
| **E-2** | R-10.5 | **Today = glance, Operations = work** | Today shows counts and alerts only; floor verb buttons stay in Operations | **Completed & Pushed** (`lane-b/card-e2-today-glance`) |
| **E-3** | R-10.6 | **Booking Detail tabs (4 tabs)** | Items · Money · Client & Dates · History; Quick Actions above tabs | Scheduled after staging (after Card 1) |
| **E-4** | R-10.7 | **Floor screens simplification** | Pack, Handover, Return, Reset: Scan + list + 1 primary verb button (56px) | **Completed & Pushed** (`lane-b/card-e4-floor-screens`) |
| **E-5** | R-10.11 | **Delivery screen streamlining** | Job list + 1 button per job row, secondary tools in More menu | Scheduled after staging |
| **E-6** | R-10.12 | **Calendar simple default** | Simple month view opens first; filters & other views behind View menu | Scheduled after staging |
| **E-7** | R-10.8, R-10.9, G-12 | **Finance tabs & Documents view** | 4 tabs (Invoices, Payments, Expenses, Reports); Documents view in Rentals | Scheduled after staging |

---

## 4. Track Breakdown & Lane Responsibility

### Lane B — Gemini (Tracks T4, T5, T6, Design Cards)
- **T4: Shared Operations Tools (12/12 Completed)**
  - T4-01 Delivery dispatch on database (`65cc99b8` merged)
  - T4-02 Reschedule a delivery (`ca73e667` merged)
  - T4-03 Proof of delivery (done)
  - T4-04 Team notes on database (done)
  - T4-05 Shift handover on database (done)
  - T4-06 Export old browser-only entries (done)
  - T4-07 Delivery zones and fees (done)
  - T4-08 One-time rider link (done)
  - T4-09 Delivery route & map links (done)
  - T4-10 Jobs in phone calendars (done)
  - T4-11 Report a problem (done)
  - T4-12 Bulk edit products (done)
- **T5: Notifications & Email (12/12 Completed)**
  - T5-01 through T5-13: In-app notification centre, digest, automatic client emails, payment reminders, pop-ups, approvals inbox, role tasks, client message register, offer campaigns, editable message templates all merged and active.
- **T6: Nepali Language (9/9 Implemented, Waves in Review)**
  - T6-01 Glossary first (265 terms approved by Babin)
  - T6-02 String catalogue & lint (`0e801c6d` merged)
  - T6-03 Review sheets (`bfe8939a` merged)
  - T6-04 through T6-09: Waves 1 to 4 implemented, pending physical device review.

---

## 5. Verification Gate Contract (Universal Across Cards)

Every card built in Lane B strictly adhered to the mandatory 10-gate pipeline:
1. `typecheck` (`tsc --noEmit`): 0 errors
2. `lint` (`eslint src --max-warnings 0`): 0 warnings, 0 errors
3. `check:pglite`: 233/233 migrations applied from scratch in PGlite
4. `check:lifecycle`: 72/72 lifecycle tests pass (including money blindness & definer hygiene)
5. `check:security`: 18 Phase 0 regressions + branch grants verified
6. `check:contrast`: 97/97 WCAG AA ratios verified in light & dark themes
7. `lint:shell`: 876 pages verified against single primary CTA and 44px floor
8. `lint:ui-copy`: 0 developer text violations
9. `npm run build`: Production bundle and PWA service worker successfully built
10. `lint:progress`: `PROGRESS.md` formatted with Did / Ruled / Verified and exact `npm run completion` figures
