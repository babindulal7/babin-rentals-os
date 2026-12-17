# Competitor configuration benchmark — Booqable, Rentman, CHEQROOM

**Dated research, 13 Dec 2026.** Sources: each vendor's official help centre, developer documentation and
product-update pages, read on 13 Dec 2026. No vendor software was decompiled or inspected. This records
**what each product lets a company configure**, not how it is built. It is inspiration for CFG-02 to CFG-18,
not a requirement to copy any interface.

**Method:** a capability counts as observed only when an official page says so. Where a page was silent, the
cell says "—", which means *not found*, not *absent*. Pages change; re-check before relying on a detail.
Plan-tier limits are noted where the vendor states them.

**Related:** [`CONFIGURATION_COVERAGE.md`](CONFIGURATION_COVERAGE.md) (our own audit, §8 is the first-pass
benchmark this replaces) · [`../plans/CFG_IMPLEMENTATION_ROADMAP.md`](../plans/CFG_IMPLEMENTATION_ROADMAP.md).

---

## 1. Headline

1. **All three treat optional features as switches.** CHEQROOM's add-ons page turns whole modules on and off
   (reservations, check-outs, closing reservations, equipment picking, quick check-out). Booqable has an app
   store and an "away mode". Babin OS has no module manager yet (CFG-13).
2. **Booking rules are first-class settings.** CHEQROOM has six booking restrictions (slot limit, minimum and
   maximum duration, minimum notice, maximum advance booking, buffer time), set per workspace and overridable
   per location, with an override permission. Booqable has rental-period modes, operating hours and time
   increments. Babin OS has the rental-day boundary and DB-enforced buffers, but no duration or notice rules
   (CFG-04).
3. **Custom roles are normal in this market.** CHEQROOM (on higher plans) and Rentman both let a company build
   roles from permission toggles; Booqable sets permissions per team member. Babin OS has nine fixed roles by
   ruling (P9). This is the strongest outside signal for decision **CFG-D1**.
4. **Core statuses stay fixed even where much else is configurable.** Rentman says its project statuses cannot
   be customised; it allows custom *warehouse* statuses instead. Booqable has a fixed order workflow, with
   "revert status" controlled by a permission. This supports the recommended answer to **CFG-D2**: keep core
   stages fixed, make operational steps configurable.
5. **Document numbering and templates are owner-editable everywhere,** and Booqable states that a numbering
   change applies only to new documents. Babin OS numbering changes only by migration (CFG-14).
6. **Rates scale by duration in every product:** Booqable price structures and rulesets, Rentman factor groups.
   Babin OS already has the tables and engine (0160) but does not use them for booking totals (CFG-05).

## 2. Capability matrix

"Babin OS" describes `main` plus the CFG fix branch, from the coverage audit. Package = the CFG package that
would close the gap.

### 2.1 Company, locations, calendar

| Capability | Booqable | Rentman | CHEQROOM | Babin OS | Package |
|---|---|---|---|---|---|
| Opening hours | Operating hours limit pickup and return days and times (R1) | — | Opening hours per account (C1) | Mock data only (`data/businessHours.ts`) | CFG-09 |
| Closed days / holidays | Holiday periods in store settings (B9) | — | Closed days, also per location (C2) | `HOLIDAYS = []` | CFG-09 |
| Locations with own rules | Locations resource in the API (B12) | Multiple stock locations; internal subrental between them (N7) | Restrictions and buffer time overridable per location (C3, C4) | Branches exist; only rental-day start overridable per branch (0158) | CFG-02/03 scope |
| Currency | — | — | Account currency editable (C1) | NPR is a product law | CFG-D7 |

### 2.2 Rentals and bookings

| Capability | Booqable | Rentman | CHEQROOM | Babin OS | Package |
|---|---|---|---|---|---|
| Rental period mode | Dates and times; fixed durations (minutes to months); single-day rentals with flexible times or fixed slots (R1) | — | — | Day mode with configurable day boundary | CFG-04 |
| Default pickup / return times | Yes; apply to back office only or also the website (R1) | — | — | `defaultPickupTime`, `defaultReturnTime` (registry) | — |
| Time picker increment | 5, 10, 15, 20, 30 min or 1 h (R1) | — | — | Fixed | CFG-04 |
| Minimum / maximum duration | Not found on the rental-period page | — | Both, per workspace and location (C3) | Minimum 1 day is a Law (Law 9); no maximum | CFG-04 |
| Minimum notice / maximum advance booking | — | — | Both (C3) | None | CFG-04, CFG-11 |
| Slot / capacity limit | — | — | Slot booking limit; capacity restrictions (C3, C5) | None | CFG-09 |
| Buffer between rentals | Padding time (B10) | — | After-booking buffer, workspace or location; soft warning with override (C4) | Account-wide or per-product prep and cleaning minutes, **DB-enforced** (0240) | Already stronger |
| Pause all bookings | Away mode (R1) | — | — | Online-booking away mode (0262) | — |
| Rules apply to staff orders too? | Option: apply to manual orders, with permission overrides (R1) | — | Users with override permission bypass restrictions, not closed days (C3) | n/a | CFG-04 |
| Required booking fields | Custom checkout fields (B8) | Extra input fields, readable by API (N9) | Make fields required on reservations and check-outs (C5) | Fixed form | CFG-09/10 |
| Recurring bookings | — | Recurring projects (N10) | Recurring reservations (C5) | None | Later |

### 2.3 Pricing and discounts

| Capability | Booqable | Rentman | CHEQROOM | Babin OS | Package |
|---|---|---|---|---|---|
| Duration price tiles / factors | Price structures; rounds up to the next tile; shared templates (B1, B2) | Factor groups (multiplier per day count) (N1) | — (not a pricing product) | `pricing_structures` tables + engine, not wired to totals (T001) | CFG-05 |
| Weekday, date-range, charge-day rules | Price rulesets (B3) | — | — | `pricing_rules` supports weekday and date range (0160) | CFG-05 |
| Client-specific discounts | — | Per-contact discounts by category; client-based discount groups (N2, N3) | — | Membership, staff, coupon discounts | CFG-05, CFG-10 |
| Existing orders after a price change | Unchanged (B4) | — | — | Line-rate snapshot (0243) | Aligned |
| Coupons | Coupons resource (B12) | — | — | `coupons` table | — |

### 2.4 Payments, deposits, tax

| Capability | Booqable | Rentman | CHEQROOM | Babin OS | Package |
|---|---|---|---|---|---|
| Deposit method | None, per product, or percentage of order; can be switched off and added by hand (B5) | — | — | Per-product default (R-24.4) + hard-coded recommendation | CFG-06, CFG-D5 |
| Deposit / type per client | Order deposit defaults come from customer settings, else the global default (B13, third-party summary — unconfirmed) | — | — | None | CFG-06/10 |
| Online payment rule | Full, partial, deposit only, or no payment; optional "pay later"; option to add the deposit at checkout (B6) | — | — | Advance tiers hard-coded (parity-tested) | CFG-06 |
| Tax profiles; inclusive/exclusive prices | Yes (B7) | — | — | One VAT rate | CFG-14 |

### 2.5 Documents, numbering, notifications

| Capability | Booqable | Rentman | CHEQROOM | Babin OS | Package |
|---|---|---|---|---|---|
| Numbering | Global or per-prefix sequences; editable next number; changes apply to new documents only (B14, B15) | Number series per document type; several series; default series per project type; yearly reset done by hand (N4, N5) | — | Formats fixed by migration; monotonic (Law 7) | CFG-14 |
| Document templates | Invoice, quote and contract templates; show/hide fields; custom CSS (B15, B16) | Quotation and call-sheet templates chosen per project type (N6) | Custom PDF templates for check-out agreements, reservations, custody, spot checks (C6) | Fixed templates | CFG-14 |
| Automatic messages | Seven editable system emails, plus manual templates with variables (B17, B18) | — | Notification settings; in-app, push, maintenance alerts; triggers on custom date fields (C7, C8) | WhatsApp templates; `notification_templates` table unused | CFG-12 |

### 2.6 Inventory, warehouse, maintenance

| Capability | Booqable | Rentman | CHEQROOM | Babin OS | Package |
|---|---|---|---|---|---|
| Tracking mode | Trackable (per unit) or bulk (quantity) per product (B11) | — | Bulk items; kits, including locked kits (C9) | Serialised and quantity products | Aligned |
| Custom fields | Checkout fields (B8) | Extra input fields (N9) | Fields on items, users, locations, bookings; text, number, date, dropdown, user; required or optional (C10) | Intel fields only (0143) | CFG-09/10 |
| Condition flags | — | Defective / lost handling (N8) | Configurable flags that can raise notifications or make items unavailable (C11) | Damage, maintenance and loss workflows (fixed) | CFG-09 |
| Planned inspections | — | Periodic inspections per serial number (N8) | Recurring preventive maintenance (C11) | None | CFG-09 |
| Optional warehouse steps | — | Custom warehouse statuses (N11) | Equipment picking and quick check-out are switches; scan items one by one is an option (C5) | Fixed stages (forward-only) | CFG-07 (CFG-D2) |
| Shortage handling | — | Alternatives and internal/external subrentals from one screen (N7) | Conflict prevention; override permission (C3) | Overbooking flag per product (0252) | CFG-09 |

### 2.7 Users, permissions, modules

| Capability | Booqable | Rentman | CHEQROOM | Babin OS | Package |
|---|---|---|---|---|---|
| Roles | Per-member permissions (manage settings, exports, revert order status, cancel orders, invoice revisions), plan-dependent (B19) | Custom user roles with graded per-module rights and a separate finance-visibility right (N12) | Fixed system roles plus custom roles from permission toggles (higher plans); location restriction (C12, C13) | Nine fixed roles, DB-enforced; money-blind set fixed (Law 6) | CFG-08 (CFG-D1) |
| Permission granularity | Listed per action (B19) | None / view / edit / delete; own vs all (N12) | View, manage, import/export, ignore conflicts and restrictions, allow in the past, extend, generate PDF, manage settings (C13) | ~89 capabilities, fixed per role | CFG-08 |
| Module switches | App store; away mode (R1, B20) | — | Add-ons page turns reservations, check-outs, closing reservations, picking on or off (C14) | Build flag only | CFG-13 |
| Auto clean-up | — | — | Archive or close stale drafts and past reservations after a set time (C15) | None | Later |

## 3. What to adopt, adapt or decline

**Adopt (fits the contract, no Law affected)**

1. CHEQROOM-style **booking restrictions** (minimum and maximum duration, minimum notice, maximum advance,
   capacity), per organisation with branch override, plus an audited override capability → CFG-04.
2. Booqable-style **apply-to-staff-bookings switch** with permission override → CFG-04.
3. **Opening hours and closed days by branch** → CFG-09.
4. **Numbering editor for future numbers only** (prefix, padding, yearly reset), as Booqable and Rentman do,
   with our monotonic rule kept → CFG-14.
5. **Document templates per booking type,** as Rentman sets per project type → CFG-14.
6. **Module switches with dependency checks,** as CHEQROOM's add-ons page, but enforced by the server → CFG-13.
7. **Custom fields with required flags** on clients, products and bookings → CFG-09/10.
8. **Condition flags that can block availability and notify** → CFG-09.

**Adapt (needs a Babin ruling first)**

1. Custom roles → CFG-D1. Recommended: per-staff *restrictions* on top of the nine roles; never widen the
   money-blind set (N-1).
2. Optional workflow steps → CFG-D2. Recommended: Rentman's split — fixed core stages, configurable
   warehouse/checklist steps.
3. Deposit by client and by percentage → CFG-D5 and CFG-06.
4. Revert-status permission (Booqable) conflicts with our forward-only stages and terminal actions (Law 3);
   only as an audited, named correction action, if at all.

**Decline**

1. Hard deletion through auto clean-up (CHEQROOM can delete drafts) — conflicts with Law 3. Archive only.
2. Anything that lets a setting change posted invoices or existing booking amounts (all vendors agree).

## 4. Sources

Booqable

- (B1) Price structures — https://help.booqable.com/en/articles/84968
- (B2) Pricing templates — https://help.booqable.com/en/articles/99366
- (B3) Advanced pricing rulesets — https://help.booqable.com/en/articles/3701999
- (B4) Price changes and existing orders — https://help.booqable.com/en/articles/1264924
- (B5) Security deposits — https://help.booqable.com/en/articles/101604
- (B6) Online payments and checkout — https://help.booqable.com/en/articles/2752430
- (B7) Tax settings — https://help.booqable.com/en/articles/681854
- (B8) Checkout settings and custom checkout fields — https://help.booqable.com/en/articles/14785650-how-to-set-up-the-checkout-settings · https://help.booqable.com/en/collections/3501970
- (B9) Store preferences — https://help.booqable.com/en/articles/8210317-getting-started-with-online-store-preferences
- (B10) Padding time — https://booqable.com/blog/why-padding-time-rentals
- (B11) Tracking methods — https://help.booqable.com/en/articles/99180
- (B12) Developer documentation (settings, tax rates, coupons, locations, employees) — https://developers.booqable.com/
- (B13) Order deposit defaults — **third-party summary** of the Booqable API (withone.ai), not yet confirmed on developers.booqable.com: https://www.withone.ai/knowledge/booqable/conn_mod_def%3A%3AGMiTy5ioIuo%3A%3Avpk6yeV_QiOMdreHA9-LjQ/md
- (B14) Document numbering — https://help.booqable.com/en/articles/4325793
- (B15) Document templates — https://help.booqable.com/en/articles/4325748
- (B16) Documents overview — https://help.booqable.com/en/articles/8210372-getting-started-with-documents
- (B17) Email types and templates — https://help.booqable.com/en/articles/3832164-email-types-and-templates
- (B18) Email variables — https://help.booqable.com/en/articles/3074416
- (B19) Team accounts — https://help.booqable.com/learn-more/team-accounts
- (B20) Order workflow and revert permission — https://help.booqable.com/en/articles/3845244-the-booqable-order-workflow
- (R1) Rental period settings — https://help.booqable.com/en/articles/2003151

Rentman

- (N1) Factor groups — https://support.rentman.io/hc/en-us/articles/360013944139
- (N2) Discounts for contacts — https://support.rentman.io/hc/en-us/articles/360013886600-Give-Discounts-to-Your-Contacts
- (N3) Discount groups — https://support.rentman.io/hc/en-us/articles/360013890780
- (N4) Number series — https://support.rentman.io/hc/en-us/articles/360014106599
- (N5) Multiple number series by project type — https://rentman.io/product-updates/version-172
- (N6) Project types and templates — https://support.rentman.io/hc/en-us/articles/360013631800 · https://support.rentman.io/hc/en-us/articles/360013367659
- (N7) Shortages and subrentals — https://support.rentman.io/hc/en-us/articles/360013771040 · https://rentman.io/product-updates/solving-equipment-shortages-with-alternatives-and-subrentals
- (N8) Maintain equipment (defective, lost, periodic inspections) — https://support.rentman.io/hc/en-us/sections/360004317839-Maintain-equipment
- (N9) API changelog (extra input fields) — https://support.rentman.io/hc/en-us/articles/26707946497042
- (N10) Project workflows (recurring projects) — https://support.rentman.io/hc/en-us/sections/360004208200-Optimize-project-workflows
- (N11) Project statuses — https://support.rentman.io/hc/en-us/articles/360013587379
- (N12) User roles — https://support.rentman.io/hc/en-us/articles/360012611160 · https://support.rentman.io/hc/en-us/articles/22185539659666
- Crew rates (price and cost rates, rate factors, overtime from time registration) — https://support.rentman.io/hc/en-us/articles/7191443180562

CHEQROOM

- (C1) Help centre index (opening hours, currency, date and time) — https://help.cheqroom.com/en/collections/11240958-help-center
- (C2) Closed days — https://knowledge.cheqroom.com/helpcenter/closed-days · https://knowledge.cheqroom.com/helpcenter/closed-days-by-location
- (C3) Booking restrictions — https://knowledge.cheqroom.com/helpcenter/booking-restrictions
- (C4) Buffer time — https://knowledge.cheqroom.com/helpcenter/using-buffer-time-to-protect-equipment
- (C5) Bookings and scheduling index (required fields, checklists, recurring, picking, scanning) — https://knowledge.cheqroom.com/helpcenter/bookings-scheduling
- (C6) PDF templates — https://knowledge.cheqroom.com/helpcenter/quick-start-end-user-guide
- (C7) Notifications — https://knowledge.cheqroom.com/helpcenter/quick-start-self-onboarding-for-basic-plan
- (C8) Notifications on custom date fields — https://help.cheqroom.com/en/articles/6990583-notifications-based-on-custom-date-fields
- (C9) Managing equipment (kits, locked kits, bulk) — https://knowledge.cheqroom.com/helpcenter/managing-equipment
- (C10) Custom fields — https://knowledge.cheqroom.com/helpcenter/how-to-use-and-manage-custom-fields
- (C11) Flags and maintenance — https://cheqroom.com/features/flagging · https://www.cheqroom.com/by-use-case/maintenance-management/
- (C12) Restricting what users can see and do — https://help.cheqroom.com/en/articles/741218-restricting-what-users-can-see-and-do
- (C13) Permission toggles — https://knowledge.cheqroom.com/helpcenter/understanding-user-roles-permissions
- (C14) Add-ons (closing reservations, check-out module) — https://help.cheqroom.com/articles/2413207-closing-reservations · https://knowledge.cheqroom.com/helpcenter/how-to-create-and-manage-check-outs-and-check-ins
- (C15) Auto clean-up — https://knowledge.cheqroom.com/helpcenter/how-to-create-and-manage-reservations

**Not covered in this pass:** Booqable's app store catalogue item by item; Rentman's full permission list and
document template editor; CHEQROOM's approval flows for self-service requests (the booking-portal page covers
branding only). Status: pending.
