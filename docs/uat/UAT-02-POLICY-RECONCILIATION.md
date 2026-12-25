# UAT-02-POLICY-RECONCILIATION — Phase A Crosswalk & Settings Authorization Matrix

**Task:** `UAT-02` — Phase A (Policy Reconciliation)  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Authority:** [`RULINGS-2026-12-25.md`](../../RULINGS-2026-12-25.md) (`R-1225.1`–`R-1225.12`)  
**Status:** **PHASE A COMPLETE (READ-ONLY)** — zero application code or hosted DB modified.

---

## 1. Decision-to-Source Reconciliation Matrix (RC24 Baseline vs Approved Policy)

| Decision | Existing Policy / Code Baseline | Approved Target (`RULINGS-2026-12-25`) | Superseded Item(s) | Work Type | Avoid Duplicate Migration? |
|---|---|---|---|---|---|
| `DEC-UAT2-1` | `rbac.ts:730` = O/C/Acc; `PERMISSIONS.md` §4.6 & DB `0018:50-55` = 5 roles | 5 roles: **O/A/M/C/Acc** | None (fixes `rbac.ts` bug) | **Code defect (`rbac.ts`)** | **No migration needed** — DB `0018` already matches! |
| `DEC-UAT2-2` | `R-06`, `0090:88-150`, `gates.ts:156` = soft gate; `COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md` conflicted | Preserve `R-06` soft gate | Conflicting wording in 24 Nov runbook | **Doc-only** *(verify `HandoverWorkspace` passes reason cleanly)* | **No migration needed** — verify `0090` active in RC24 |
| `DEC-UAT2-3` | `R-1220.5` / `O-86` / `0330` = Owner-only | Delegated per-tx limits (50k/25k/10k/5k, Owner unlimited), no self-approval | Supersedes `R-1220.5` / `O-86` **only after verified** | **DB + RPC + UI + settings** | **Check RC24 first**; add forward-only migration after `0331` |
| `DEC-UAT2-4` | `0069` & `rbac.ts:478` = O/M (no 50k limit); `0057` = damage 25k; Admin excluded | Manager `< NPR 50,000` (`5,000,000` paisa), Owner `≥ 50,000`, Admin excluded, sole-active-Owner purchase exception | Clarifies `O-85` provisional figure into approved rule | **DB + UI + concurrency check** | Review `0069` & `0331`; forward-only upgrade |
| `DEC-UAT2-5` | `0297:71-73` allows Admin on **every** key; `rbac.ts:853` Owner-only | Per-key allow-list (`operationalDayStart`, `rentalIntelligenceEnabled` for Admin; sensitive/unclassified = **Owner-only**) | Closes `0297` blanket Admin grant | **DB RPC (`set_setting`) + UI** | Forward-only replacement of `set_setting` |
| `DEC-UAT2-6` | `0018:193-198` lets O/A/M update `audit_settings`; `0057`/`0069` skip `approved_by = auth_user_id()` | `audit_settings_update` = **Owner-only**; `audit_events_select` stays O/A/M (`R-1212.14`); enforce actor identity | Fixes `0018:193` & `0057:100`/`0069:110` TODOs; syncs `PERMISSIONS.md` §4.10/§13 `A-a` | **DB RLS + trigger + doc sync** | Forward-only migration |
| `DEC-UAT2-7` | `0018:76-88` allows 5 roles to UPDATE `security_deposits` directly (zero `BEFORE UPDATE` trigger!) | Route all balance reductions via authorized workflows honoring `DEC-UAT2-3` | Replaces direct-write exposure | **DB trigger + atomic RPC** | Forward-only migration (paired with `DEC-UAT2-3`) |
| `DEC-UAT2-8` | `config.toml:189,193` = 8 + complexity (b); `System.tsx:281` stale 12/90d; no server lockout | 8 chars, 4 classes, no expiry, 5 fails → 30 min server lockout | Supersedes stale 12-char / 90-day text | **UI copy + server lockout + hosted Auth check** | Forward-only migration/Edge Function for lockout |
| `DEC-UAT2-9` | 3 helpers disagree (`rbac.ts:89`, `rbac.ts:1268`, `nav.ts:272`) | Staff → `/today`, **`Driver` → `/operations`**, **`Client` → `/rentals`** | Supersedes `Driver → /today` in `getRoleHomePath`/`defaultNavTarget` | **Code consolidation** | **No migration needed** |
| `DEC-UAT2-10` | `N-5`; repo at `0331`; staging drifted | Exact reconciled RC24 manifest only, after 13 gates | Preserves `N-5` | **Ops / reconciliation** | Exact manifest only (do NOT blind-apply `0321–0331`) |
| `O-87` | `cancelRental.ts:126` writes fee into reason text only; `0212` stores tiers | Reuse Draft invoice, 1 `"Cancellation fee"` service line + VAT, reconcile advance | Closes `O-87` (`OPEN` since 19 Dec) | **DB RPC + `cancelRental` + UI** | Forward-only RPC (review `0212` & `0096`/`0168`) |
| `O-88` | Floor `create_booking` uses `daily_rate × days` (ignores `pricingStructures.ts`) | Complete authoritative pricing engine in Postgres matching `pricingStructures.ts` | Closes `O-88` (`OPEN` since 19 Dec) | **DB engine + `create_booking` + parity tests** | Forward-only RPC/functions |

> **Important Note on Existing Sole-Active-Owner Purchase Exception:** A full repo grep for `sole.*owner` / `last.*owner` / `only.*owner` across `supabase/migrations/*.sql` and `src/**/*.ts` found **no existing implementation** of a sole-active-Owner purchase self-approval exception in the baseline checked (`36784b1cb`), though `0101` protects the last active Owner from demotion/deactivation. **Confirm against the exact RC24 candidate SHA** before implementing `DEC-UAT2-4` so no existing rule is duplicated or contradicted.

---

## 2. Complete Settings Authorization Matrix (`DEC-UAT2-5`)

Enumerated from **all 39 keys** currently registered in `src/lib/settingsRegistry.ts` (`set_setting()` in `0297`), plus the new Owner-only approval limit settings required by `DEC-UAT2-3`. **Rule: Any unknown or unclassified key fails closed to `Owner`-only!**

| # | Setting Key (`settingsRegistry.ts`) | Category | Money Key? | Location Override? | Proposed Write Authority | Classification Basis |
|---|---|---|---|---|---|---|
| 1 | `organisationName` | Business | No | No | **Owner** *(verify if Admin needed)* | Identity / tax header |
| 2 | `businessDescription` | Business | No | No | **Owner** | Identity |
| 3 | `vatNumber` | Business / Tax | No | No | **Owner** | Legal/IRD tax identifier |
| 4 | `vatRatePercent` | Finance / Tax | **Yes** | No | **Owner** | Tax calculation (sensitive) |
| 5 | `crewPayoutTdsPercent` | Finance / Tax | **Yes** | No | **Owner** | Tax withholding (sensitive) |
| 6 | `crewCoordinationFeeRupees` | Finance | **Yes** | No | **Owner** | Pricing/fee rule |
| 7 | `lateNightDeliveryRupees` | Finance | **Yes** | No | **Owner** | Pricing/fee rule |
| 8 | `paymentTermsDays` | Finance | **Yes** | No | **Owner** | Financial terms |
| 9 | `overdueStopDays` | Finance / Credit | No | No | **Owner** | On-stop policy (`R-25.4`) |
| 10 | `staffDiscountPercent` | Finance | **Yes** | No | **Owner** | Discount policy (`W68`) |
| 11 | `latePaymentPercentPerMonth` | Finance | **Yes** | No | **Owner** | Financial penalty rule |
| 12 | `allowDepositSkipOnClose` | Finance / Control | No | No | **Owner** | Financial control bypass (`0155`) |
| 13 | `sessionTimeoutMinutes` | Security | No | No | **Owner** | Security control |
| 14 | `passwordPolicy` | Security | No | No | **Owner** *(read-only info key)* | Security control |
| 15 | `density` | UI Preference | No | No | **Owner** *(or per-user pref)* | Global UI default |
| 16 | `dateFormat` | UI Preference | No | No | **Owner** | Global formatting |
| 17 | `decimalPlaces` | Finance / Format | No | No | **Owner** | Financial display precision |
| 18 | `weekStarts` | Operational | No | No | **Owner** | Calendar config |
| 19 | `language` | UI Preference | No | No | **Owner** *(per-user overrides exist)* | Global language default |
| 20 | **`operationalDayStart`** | Operational | No | **Yes** | **Owner + Admin** | **Explicitly approved (`B26` / `0238`)** |
| 21 | `unitAvailabilityRule` | Operational | No | No | **Owner** *(fail closed)* | Affects GiST / booking safety |
| 22 | `rentalTurnaround` | Operational | No | No | **Owner** *(fail closed)* | Affects availability window |
| 23 | `timeBetweenRentals` | Operational | No | No | **Owner** *(fail closed)* | Affects availability window |
| 24 | `packingTreeGrouping` | Operational | No | No | **Owner** | Floor display |
| 25 | `packingPhotosRequired` | Security / Evidence | No | No | **Owner** | Evidence gate weakening risk |
| 26 | `evidenceRetentionDays` | Security / Compliance | No | No | **Owner** | Retention / compliance |
| 27 | `resetNeededNextHours` | Operational | No | No | **Owner** | Floor queue timing |
| 28 | `businessPhone` | Business | No | No | **Owner** | Public/invoice contact |
| 29 | `ownerWhatsappNumber` | Business / Security | No | No | **Owner** | Owner escalation target |
| 30 | `defaultPickupTime` | Operational | No | No | **Owner** | WhatsApp/booking default |
| 31 | `defaultReturnTime` | Operational | No | No | **Owner** | WhatsApp/booking default |
| 32 | **`managerApprovalsToOwner`** | **Security / Approval** | No | No | **Owner ONLY** | **Approval routing (`0266`/`0331`)** |
| 33 | **`paymentHoldEnabled`** | **Security / Finance** | No | No | **Owner ONLY** | **Payment hold guard (`0298`)** |
| 34 | **`rentalIntelligenceEnabled`** | Operational Pilot | No | No | **Owner + Admin** | **Explicitly approved (`R-1219.5` / `O-75`)** |
| 35 | `bookingMinRentalDays` | Booking Rules | No | No | **Owner** | Booking constraint (`0296`) |
| 36 | `bookingMaxRentalDays` | Booking Rules | No | No | **Owner** | Booking constraint (`0296`) |
| 37 | `bookingMinNoticeHours` | Booking Rules | No | No | **Owner** | Booking constraint (`0296`) |
| 38 | `bookingMaxAdvanceDays` | Booking Rules | No | No | **Owner** | Booking constraint (`0296`) |
| 39 | `bookingRulesScope` | Booking Rules | No | No | **Owner** | Booking constraint (`0296`) |
| 40+ | **`approvalLimit.*` (new, `DEC-UAT2-3`)** | **Finance / Approval** | **Yes** | No | **Owner ONLY** | **Delegated limits (integer paisa)** |
| * | **Any unknown / unclassified key** | — | — | — | **DENY (fail closed)** | `settings_registry_key` + Owner default |

> **Fail-Closed Principle:** Starting strictly with **2 Admin-writable operational keys** (`operationalDayStart` and `rentalIntelligenceEnabled`) preserves every explicit prior ruling (`B26`, `R-1219.5`) without inventing Admin authority over security, money, evidence, or booking-rule keys. Any additional Admin-delegable key requires an explicit Owner addition.

---

## 3. Superseded Policies & References to Update

| Older Policy / Document | Superseded Element | Replaced By |
|---|---|---|
| `R-1220.5` / `O-86` (Owner-only fallback) | Reversal & deposit release Owner-only forever | `R-1225.3` (`DEC-UAT2-3`) — **only after verified implementation** |
| `docs/verification/COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md` (24 Nov) | Warehouse blocked on unpaid handover; Accounts releases deposit | `R-1225.2` (`R-06` soft gate) + `R-1225.3` (limits; Owner-only until verified) |
| `docs/plans/evidence/STAFF_TRAINING_PHASE1.md` | Manager/Admin/Owner reverses payment | Updated note citing `R-1225.3` (Owner-only during trial until verified) |
| `docs/PERMISSIONS.md` §4.10 / §13 `A-a` | Accounts listed on audit view | `R-1212.14` + `R-1225.6` (Accounts excluded) |
| `src/modules/settings/sections/System.tsx:281` | *"min 12 chars ... 90-day expiry"* | `R-1225.8` (8 chars, 4 classes, no expiry, 5/30 lockout) |
| `src/lib/rbac.ts:89, 1268` / `nav.ts:272` | Divergent Driver/Client landing routes | `R-1225.9` (`Driver → /operations`, `Client → /rentals`, Staff → `/today`) |
| `docs/OPEN_DECISIONS.md` `O-87`, `O-88` | Status `OPEN` | Status `APPROVED 2026-12-25` (`R-1225.11`, `R-1225.12`) |
