# REAL-DEVICE-TEST-PLAN — Mobile, Tablet & Desktop Acceptance

**Task:** `UAT-01` — Internal Trial Acceptance Preparation  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Breakpoint Authority:** `src/lib/breakpoints.ts` (`BP = { phone: 768, desktop: 1280 }`; `TEST_WIDTHS = [390, 800, 1194, 1280, 1920]`), `docs/PRODUCT_RULES.md` Laws 13–14, `docs/USABILITY_TESTS.md` §1–§2  
**Device Day Alignment:** **Sunday, 2027-01-10** (26 Poush 2083, `R-1212.8`) — *note: physical hardware/scanner/printer acceptance does not block Phase 1 Dec 31 desk internal launch, while responsive viewport checks run before/during Dec 31 trial.*  
**Execution Status:** **PENDING VERIFIED RC24 CANDIDATE** *(no code modified; staging only)*

---

## 1. Breakpoints, Test Widths & Touch Floor Standards

| Viewport Class | Range (`src/lib/breakpoints.ts`) | Required Test Widths | Primary Device Examples | Mandatory Touch Floor |
|---|---|---|---|---|
| **Phone** | `< 768px` *(min `360px`, Law 13)* | `360px` (floor), `375px` (screen check), **`390px`** (primary) | iPhone 17 Pro / iPhone 14–15, Android mid-range (Chrome) | Primary floor verbs: **≥ 56px**<br>All buttons/chips/inputs: **≥ 44px** |
| **Small Tablet** | `768px – 1279px` | **`800px`**, `820px` (screen check) | iPad Mini / iPad 10.2" portrait / Split-screen | Controls: **≥ 44px**<br>Table rows: **≥ 56px** |
| **Large Tablet** | `768px – 1279px` *(must NOT resolve to desktop!)* | **`1194px`** | M4 iPad Pro 11" landscape | Controls: **≥ 44px**<br>Table rows: **≥ 56px**<br>**Zero hover-only menus!** |
| **Desktop Base** | `≥ 1280px` | **`1280px`** (exact boundary) | Counter laptop / MacBook Air | Controls: **≥ 44px** |
| **Desktop Wide** | `≥ 1280px` | `1440px` (screen check), **`1920px`** | Counter Full HD monitor | Controls: **≥ 44px** |

> [!NOTE]
> The breakpoint is **1280px** (not legacy 1180px) specifically so an iPad Pro 11" in landscape (`1194px`) stays in `tablet` mode and receives touch-safe layouts instead of mouse-density desktop tables.

---

## 2. Device & Browser Matrix

| Device Slot | Device / OS | Browser | Roles Tested | Primary Workspaces | Priority |
|---|---|---|---|---|---|
| **M-1 (iOS Phone)** | iPhone (confirmed hardware: iPhone 17 Pro) | Safari (latest iOS) + Home Screen PWA | Warehouse, Driver, Coordinator | Today, Scan/Pack, Handover, Return, Damage Photo, Rider Link | **P0 (Phase 1+2)** |
| **M-2 (Android Phone)** | Mid-range Android (e.g. 360–390px wide) | Chrome (latest Android) | Warehouse, Driver, Technician | Today, Operations queues, Fuel Expense, Return, Camera Upload | **P0** |
| **T-1 (iPad Landscape/Portrait)** | M4 iPad Pro 11" / iPad 10.2" | Safari (iPadOS) | Warehouse, Technician, Coordinator | Packing, Handover **touch signature**, Return triage, Reset, Calendar | **P0** |
| **D-1 (Counter PC)** | Windows PC / Mac Laptop (`1280–1440px`) | Chrome + Edge | Coordinator, Accounts, Manager, Owner | New Rental, Booking Detail, Finance, Invoices, Daily Closing, Settings | **P0** |
| **D-2 (Wide Monitor)** | Counter Full HD Monitor (`1920px`) | Chrome | Owner, Accounts, Manager | Rentals Table, Inventory, DataTable resize/density, Reports, Audit Log | **P1** |
| **D-3 (Cross-Browser)** | macOS / iPad / Windows | Safari WebKit & Firefox spot check | Coordinator, Warehouse | Date pickers, Print Invoice PDF, Signature Canvas | **P1** |

*Phase 2 Hardware Deferred Until Device Day (2027-01-10, `R-1212.8`):* Bluetooth/USB barcode scanner rapid-fire throttling (1.5s duplicate ignore), thermal QR label printer alignment, native OS share-sheet validation. Manual serial typing and ticking **must** work 100% identically in Phase 1.

---

## 3. Core Per-Device Acceptance Scenarios

### 3.1 Mobile Phone (`360px` / `375px` / `390px`)

| ID | Test Scenario | Role | Pass Criteria | Status |
|---|---|---|---|---|
| **DEV-M01** | Fixed 5-slot bottom bar (`Today · Rentals · Scan · Inventory · More`) | Warehouse / Coord / Driver | Fits cleanly with zero horizontal scroll; restricted items omitted without sliding `Scan` out of centre; respects iOS home-indicator `safe-area-inset-bottom` | `PENDING` |
| **DEV-M02** | One-handed floor verbs (`Start Packing`, `Handover`, `Return & Inspect`, `Cleaning & Reset`) | Warehouse | Primary CTA height **≥ 56px**, sticky footer reachable with thumb, never buried behind keyboard or bottom bar | `PENDING` |
| **DEV-M03** | Camera damage photo capture & upload (`L68` / `T2-01`) | Warehouse | Opens native camera / photo picker cleanly; shows `compressing → uploading → saved` (never fake `saved` before server confirms); retries cleanly if interrupted | `PENDING` |
| **DEV-M04** | Virtual keyboard clearance on serial search & note inputs | Warehouse / Driver | Focused input & Save/Confirm button remain visible above iOS/Android keyboard; spaces/dashes accepted in phone/serial/amount inputs | `PENDING` |
| **DEV-M05** | Driver trip run & proof of delivery | Driver | Trip card readable outdoors (high contrast); receiver phone tap-to-call works; proof photo + signature save; **0 rupee figures** | `PENDING` |
| **DEV-M06** | Light & Dark theme readability + WCAG AA contrast | All | Text readable in bright outdoor/warehouse light; JetBrains Mono renders numbers cleanly; status always uses **icon + label + colour** | `PENDING` |
| **DEV-M07** | Long Nepali/English strings & tables (`Asar`/`Hind` `.woff2`) | All | No clipped labels, broken wrap, or horizontal overflow at `360px`; cached fonts load offline | `PENDING` |
| **DEV-M08** | Phone `More` sheet & deep link navigation | Coord / Warehouse | All permitted secondary modules reachable; opening another booking from Return and going back preserves context/draft warning | `PENDING` |

### 3.2 Tablet / iPad (`800px` / `820px` / `1194px`)

| ID | Test Scenario | Role | Pass Criteria | Status |
|---|---|---|---|---|
| **DEV-T01** | `1194px` stays in `tablet` layout (NOT desktop!) | Warehouse / Coord | No hover-only controls; touch-sized rows (`≥56px`) and buttons (`≥44px`); inspector/drawers adapt cleanly | `PENDING` |
| **DEV-T02** | Touchscreen receiver signature at Handover (`T2-02`) | Warehouse | Smooth finger/Apple Pencil drawing; page does **not** scroll while signing; `Clear` and `Confirm` buttons ≥44px; PNG persists & renders on Booking Detail | `PENDING` |
| **DEV-T03** | Portrait ↔ Landscape rotation mid-workflow | Warehouse | Rotating iPad during Pack / Return does **not** wipe ticked items, notes, or unsaved photos | `PENDING` |
| **DEV-T04** | Shared-device PIN switch (`T1-15`) | Owner → Warehouse | Switching user unmounts previous session tree (`limboState`), clears sensitive data, displays zero money for Warehouse | `PENDING` |
| **DEV-T05** | Return triage with split custody + damage flag | Technician | Two-column layout readable without horizontal scroll; partial return count summary crystal clear; damage refusal reason box works with on-screen keyboard | `PENDING` |
| **DEV-T06** | Modal / drawer bounds check | Coordinator | `New Rental`, `Record Payment`, `Quick Create Client`, `Damage Report` modals fit inside `800×600` & `1194×834` with scrollable body and visible footer | `PENDING` |

### 3.3 Desktop (`1280px` / `1440px` / `1920px`)

| ID | Test Scenario | Role | Pass Criteria | Status |
|---|---|---|---|---|
| **DEV-D01** | Exact `1280px` breakpoint transition | Coord / Owner | Sidebar, header, and table layouts render cleanly right on the `1280px` boundary (no overlap or collapsed double-nav) | `PENDING` |
| **DEV-D02** | Wide `1920px` workspace density & `DataTable` prefs | Accounts / Owner | Tables (`Rentals`, `Inventory`, `Clients`, `Payments`, `Expenses`) resize cleanly (`72–640px`), toggle density (`compact`/`standard`/`comfortable`), persist layout locally, zero PII in `localStorage` | `PENDING` |
| **DEV-D03** | Keyboard navigation & Command Palette | Coordinator | `Tab` / `Shift+Tab` focus rings visible; `Esc` closes modals (warns on unsaved edits); `Cmd/Ctrl+K` finds bookings/clients (no money leaked for floor roles!) | `PENDING` |
| **DEV-D04** | Invoice & Quote Print / PDF (`A4`) | Accounts / Coord | Clean print layout, branch address/phone & VAT `623587106` in header, lakh-grouped `Rs`, no sidebar/buttons printed, no cut-off rows | `PENDING` |
| **DEV-D05** | Direct deep-link refresh (`vercel.json` / SPA rewrite) | Any | Hard refresh (`F5`) on `/rentals/BK-.../packing`, `/finance?tab=closing`, `/inventory` loads screen cleanly (never 404) | `PENDING` |
| **DEV-D06** | Multi-tab session sync & logout | Owner / Coord | Logging out in Tab 1 clears/locks Tab 2; role switch never leaks previous role's cached figures | `PENDING` |
| **DEV-D07** | Public pages isolated CSS (`/pay/link/:token`, `/rider/:token`, `/unsubscribe`) | Public | Load cleanly without app shell bleed or broken styles | `PENDING` |

---

## 4. Network Resilience, Offline & Race Condition Tests

| ID | Scenario | Device | Expected Behavior | Status |
|---|---|---|---|---|
| **DEV-N01** | Airplane mode → attempt `Confirm Booking`, `Pack`, `Handover`, `Return`, `Record Payment` | Phone / Tablet | **Fail-closed (`R-40`):** inline message says `"Not saved"` / offline; **never** fake success or silently queue custody/money | `PENDING` |
| **DEV-N02** | Slow 3G / throttled network → double-tap `Confirm & Next` or `Save Client` | Phone / PC | Button disables while in flight; `client_uuid` idempotency prevents duplicate rows; sticky footer shows exact error or held status (`OS-BUG-01` / `OS-BUG-02` check) | `PENDING` |
| **DEV-N03** | Connection drops mid-Confirm (write succeeds on server, response lost) | Tablet / PC | Reconciles stage against server on retry; advances without creating duplicate transition or falsely claiming failed | `PENDING` |
| **DEV-N04** | Offline cached read & PWA reload | Phone | App shell & self-hosted `.woff2` fonts (incl. Nepali) load without white screen; banner clearly indicates offline state | `PENDING` |
| **DEV-N05** | Two devices race to pick up / reserve same unit simultaneously | Phone + PC | Exactly one succeeds; second gets clear conflict error (`GiST` / `0301`) | `PENDING` |

---

## 5. Five-Second Screen Check Rubric (`docs/USABILITY_TESTS.md` §1)

Run on **every key screen** at `375px`, `820px`, and `1440px` during UAT:

| # | Check | Pass Criteria |
|---|---|---|
| 1 | **Which screen is this?** | Visible page title matches button/link that opened it |
| 2 | **Which booking, client or item?** | Number and name on screen (not only URL bar) |
| 3 | **Where am I in the app?** | Active nav item marked by >1 cue (colour + bar/bold) |
| 4 | **What do I do next?** | One primary verb button clearly stronger than secondary actions |
| 5 | **How do I search / exit?** | Search in expected place; back/close warns before losing typed work |
| 6 | **Honesty check** | `"Saved"` only after server confirm; Loading ≠ Empty ≠ Error; Blocked button says why next to it |
| 7 | **Touch & reading** | Zero hover required; ≥44px (≥56px floor verbs); labels outside inputs; crisp contrast |
| 8 | **Forgiving forms** | Spaces/dashes accepted & cleaned in phones, PANs, serials, amounts |

---

## 6. Device Test Execution & Evidence Log Template

| Date (NPT) | Tester (Role) | Device · OS · Browser | Viewport | Test IDs Run | Result (`PASS`/`FAIL`) | Screenshot / Defect Ref (`FB-##`) |
|---|---|---|---|---|---|---|
| `YYYY-MM-DD` | `uat-warehouse` | `iPhone 17 Pro · iOS · Safari` | `390px` | `DEV-M01..M08` | `PENDING RC24` | — |
| `YYYY-MM-DD` | `uat-warehouse` | `Android · Chrome` | `360px` | `DEV-M01..M07` | `PENDING RC24` | — |
| `YYYY-MM-DD` | `uat-technician` | `M4 iPad Pro 11" · Safari` | `1194px` | `DEV-T01..T06` | `PENDING RC24` | — |
| `YYYY-MM-DD` | `uat-coord` | `Counter PC · Chrome` | `1280px` | `DEV-D01..D06` | `PENDING RC24` | — |
| `YYYY-MM-DD` | `uat-accounts` | `Counter Monitor · Chrome` | `1920px` | `DEV-D02, D04` | `PENDING RC24` | — |

### Device-Day Hardware Prep (For Sun 2027-01-10, `R-1212.8`)
- [ ] Charge all test phones & iPads ≥90% the night before.
- [ ] Print 10 synthetic QR/barcode labels for Phase 2 scanner & label-printer check.
- [ ] Prepare staging synthetic bookings (`BK-SYN-*`) before staff arrive.
- [ ] Capture screen recordings **only with participant consent** and **no real client PII**.
