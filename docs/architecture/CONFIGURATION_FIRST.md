# Configuration-first architecture — the contract (CFG-01)

**Status: PROPOSAL — NOT YET APPROVED.** It becomes the contract only when Babin merges this file
(`docs/AGENT_WORKFLOW.md` labelling rule). It changes no Law, permission, gate or business figure. Where it
touches one, it records the question for Babin instead (§10).

**Written:** 12 Dec 2026, from `main` at `bcc9b80` (merge of PR #585). **Evidence:**
[`docs/audits/CONFIGURATION_COVERAGE.md`](../audits/CONFIGURATION_COVERAGE.md). **Plan:**
[`docs/plans/CFG_IMPLEMENTATION_ROADMAP.md`](../plans/CFG_IMPLEMENTATION_ROADMAP.md).
**Owner brief:** `BABIN_RENTALS_OS_CONFIGURATION_FIRST.md` (CFG-01 to CFG-18), supplied 12 Dec 2026.

---

## 1. Goal and position in the authority order

The goal is a rental management platform that a rental company configures through Settings, without changing
source code. Babin Rentals' current policies become the **Babin default preset**: editable values, not constants.

This document is an engineering contract. It sits **below** every source in `docs/00_READ_FIRST.md` §1:

- It never overrides `docs/PERMISSIONS.md`, a `RULINGS-*.md` entry or a Law in `docs/PRODUCT_RULES.md`.
- Making a ruled value *editable* is an engineering change. Changing the value itself is a business decision.
  The preset keeps the ruled value until Babin changes it in Settings or in a ruling (B-5).
- Where configurability itself conflicts with a Law or permission (custom roles vs P9, optional stages vs
  forward-only stages, discount approval vs Law 10), it is an **open decision** (§10), not a design choice.

Multi-company SaaS (tenant isolation, onboarding, billing) is **out of scope**. Nothing here assumes the
current single-organisation RLS is safe for several companies.

## 2. What may be configured, and what may not

Every rule in the code falls into exactly one class. The coverage audit uses these labels.

| Class | Meaning | May a setting turn it off? |
|---|---|---|
| **Business policy** | A choice a rental company makes: rates, tiers, windows, thresholds, optional steps, who approves | Yes. Babin's value becomes the preset |
| **Presentation preference** | Density, theme, language, date display. Per user or per device | Yes. Never shared policy |
| **Invariant** | Arithmetic, data integrity, authorisation boundaries, audit, legal obligation | **No.** Only a migration plus Babin's ruling changes it |

### 2.1 Invariants — never a toggle

These stay fixed however the platform is configured. Each one is protected by a gate today. The audit lists
file:line evidence.

| Invariant | Source | Why it cannot be a setting |
|---|---|---|
| Integer paisa; half-up rounding at each displayed step | `src/lib/money.ts`; AGENTS.md | A configurable rounding mode silently changes posted totals |
| Payments immutable; corrections are reversal rows | Law 4, N-4 | Audit evidence and reconciliation depend on it |
| Deposits are liabilities, never in Rental Total or Outstanding | Law 5 | A "zero deposit" policy is allowed. Re-classifying deposits as revenue is not |
| Money-blind roles: Warehouse, Technician, Driver, Client | Law 6, N-1, `auth_can_view_money()` (0267) | Widening the set leaks every figure |
| Nothing is deleted; terminal actions only | Law 3, P5 | A "disable module" switch hides features. It never removes rows |
| Monotonic document numbers from `next_document_number()` | Law 7 | Prefix and format may become settings. Reuse and reset may not |
| `client_uuid` idempotency on every write | Law 8 | Configuration writes use it too |
| Rental ≥ 1 day; half-open `[start, end)` intervals | Law 9, `rentalDays.ts:93`, `availability.ts:103` | Changing the boundary changes conflict detection |
| GiST reservation exclusion; fail-closed custody transitions | R-26, R-40 | Availability policies change *what* is reserved, never *whether* overlap is checked |
| Discount percentage 0–100 | `money.ts:189` | Arithmetic validity, not a business ceiling |
| Audited overrides carry actor, role, time and a reason of 10+ characters | P6, `lateFee.ts:117` | The reason length may grow. Removing the reason may not |
| Deny by default; UI ⊆ DB; no self-approval; no self-escalation | P1, P3, P7, N-3 | Configurable permissions are evaluated by the database |
| Client portal isolation | P8, N-7 | No setting widens a client's view |
| Store AD in UTC; BS is rendered | Law 2 | Display calendar may vary. Storage may not |
| Last recoverable Owner account cannot be removed or demoted | Owner-only list (PERMISSIONS §6.2), brief rule 7 | Lock-out has no in-app recovery |
| Posted invoices, accepted quotes, closed bookings and audit rows are not rewritten by a policy change | Brief rule 6, Law 4 | Contractual and legal evidence |
| Tax law (VAT Act rate, invoice timing) | R-24.2, O-6, O-17 | A VAT *setting* exists. Its value follows the law and the accountant, never a convenience |

## 3. Two storage shapes, one registry

The audit found one working settings store (scalar values) plus several typed policy tables that were built
separately. The contract keeps both and puts one registry over them. **No third system and no second pricing
engine.**

| Shape | Use it for | Existing examples |
|---|---|---|
| **Scalar setting** — a row in `settings` (0158) | One value: a number, a choice, a time, a text, on/off | `vatRatePercent`, `operationalDayStart`, `rentalTurnaround` |
| **Policy table** — a typed table with its own RLS, audit trigger and `retired_at` | A list of rules: tiers, grids, structures, plans, templates | `cancellation_fee_tiers` (0212), `pricing_structures`/`pricing_rulesets` (0160), `delivery_zone_vehicle_fees` (0245), `coupons` (0006), `membership_plans` (0005), `notification_templates` (0008), `number_sequences` (0007) |

Rule tables are never packed into a JSON blob inside `settings`. The `settings_value_scalar` check (0158) stays.
A table gets column-level types, foreign keys, RLS that hides money from money-blind roles, and an audit
trigger. A blob gets none of those.

### 3.1 The registry (extends `src/lib/settingsStore.ts`)

`SETTING_SPECS` is the registry. CFG-02 extends `SettingSpec`. It does not replace it. Each definition carries:

| Field | Purpose | Today |
|---|---|---|
| `key` | Stable, never renamed (N-6 by analogy: a key is a capability string) | ✓ |
| `kind`, `options`, `validate`, `default` | Type and validation | ✓ (scalar only) |
| `category`, `label`, `help`, `aliases` | Settings navigation and search | Partly, in section files |
| `scopes` | `org`, `location`, `user`, `device` | Hard-coded lists: `DEVICE_LOCAL_KEYS`, `settings_location_overridable()` |
| `money` | Law 6 visibility | SQL only: `settings_is_money_key()` (0249) |
| `editCapability`, `viewCapability` | Who may change or read it | One rule for all keys: Owner or Admin (`set_setting`, 0238) |
| `serverValidated` | The SQL validator exists | Only `operationalDayStart` |
| `consumers` | The engines and RPCs that must obey it | Free text `readBy` in section files, untested |
| `effective` | `immediate` · `prospective` · `scheduled` | Implicit |
| `snapshot` | Which transaction column freezes the resolved value | `bookings.rental_day_start`, `bookings.vat_rate` |
| `sensitivity` | `normal` · `money` · `security` · `contact` | Implicit |
| `failMode` | What a reader does when the value is missing or invalid: `default` or `block` | Always `default` |
| `preset` | The Babin preset value and its ruling reference | The `default` plus code comments |

**One source, two mirrors.** The TypeScript registry is the source of the definition. The database gets a
generated allowlist: a `settings_definitions` table or an immutable SQL function, written by migration. It
carries key, type, bounds, money flag, overridable scopes and edit capability. `set_setting` refuses any key
not in the allowlist and validates bounds server-side. A test asserts that the two match. This is the pattern
already used for permissions (`rbac.ts` ⊆ RLS, P3).

### 3.2 A control is done only when all six hold

The brief's rule 2, written as a checklist every CFG card must tick:

1. **Persisted:** server-side for shared policy, local only for presentation.
2. **Validated:** client *and* server, with the same bounds.
3. **Enforced:** every consumer listed in `consumers` reads it, and a test fails if one does not.
4. **Audited:** a `settings_history` row or a policy-table audit row with actor, time, old and new value.
5. **Permissioned:** by the database, with the UI mirroring it.
6. **Tested:** default parity, boundaries, unauthorised write refused, reload, second device.

A control that fails any of these renders read-only with its reason, the way product laws do today (see the
header of `settingsStore.ts`). It never renders as a working input. The audit found nine keys that fail item 3
(audit §4.1).

## 4. Scope and precedence

```text
invariant (code + SQL)                    — never overridden
  └─ organisation baseline (settings.scope = 'org')
       └─ branch / location               — only keys whose definition allows it
            └─ product or client policy   — only through a named resolver (below)
                 └─ authorised booking override — audited, snapshot on the booking
user / device presentation preferences   — separate; never shared policy
```

- **Opt-in per key.** Today only `operationalDayStart` may be overridden per location
  (`settings_location_overridable()`, 0158:91). New overridable keys are added one at a time, by migration.
- **Product and client policy use explicit resolvers, never last-write-wins.** Examples: the per-product
  deposit (R-24.4, `productDeposit.ts`) and the membership discount (`pricingPipeline.ts`). Each resolver states its
  order and has a test for every conflict it resolves.
- **The UI shows** the effective value, where it came from (org, branch, product, booking), and a "reset to
  inherited" action. Showing a branch value without its source is a defect.
- **One resolver per side.** `getSettingForLocation()` on the client and the same order in SQL
  (as `create_booking` does for `operationalDayStart`, 0238). Parity is tested.

## 5. Persistence, revisions and consistency

| Requirement | Contract |
|---|---|
| Shared policy | Database only, through `set_setting` or a policy-table RPC. Never `localStorage` |
| Device preferences | `localStorage` through `safeStorage`. Listed in the registry as `scope: device` |
| Concurrency | Every write carries `expected_revision`. A stale revision is refused with "changed by X at T, reload". Today there is none: last write wins (audit F-2) |
| History | `settings_history` stays append-only (0158 triggers). Add `reason` (required for money and security keys) and `revision` |
| Missing value | The reader falls back to the **server-resolved preset**, never to an older `localStorage` copy. For `failMode: block` keys (money, security, availability), a write path that needs the value refuses while it is unknown. Today a missing row falls back to the device's old local copy (audit F-5) |
| Invalid value | Logged, shown in Settings as "needs attention", and never silently replaced by a *more permissive* value. Today invalid rows are dropped silently (audit F-6) |
| Offline | Cached values may drive display. A money, availability or custody decision that needs a fresh value is fail-closed, which matches R-40 |
| Fan-out | The `settings` table is the sync point. Devices re-hydrate on focus and on realtime change (CFG-17) |

### 5.1 Draft → validate → publish → effective

High-impact policy changes (pricing, tax, advance, deposit, cancellation, permissions, workflow) use a draft:

1. **Draft:** saved, versioned, invisible to engines.
2. **Validate:** the server checks bounds and conflicts. The simulator (§7) shows the effect on sample bookings.
3. **Publish:** creates a new revision with `effective_from`, either now or a future date.
4. **Rollback:** publishes the previous values as a *new* revision. History is never edited.

Low-impact scalar settings (pickup time, density, reset window) save directly, as they do today.

## 6. Transaction policy snapshots

**Rule:** a setting change applies to new work. Existing contractual amounts never move silently.

| Transaction | Snapshot point | Already frozen | Gap |
|---|---|---|---|
| Booking | `create_booking` (R-43) | `rental_day_start`, `vat_rate`, line `rate`, `rate_overridden`, `line_total`, `price_breakdown` (0238, 0243) | Advance rule, deposit rule, cancellation tier revision, discount rule ids, policy revision id |
| Quote | Quote acceptance | Booking columns above | Quote validity window, accepted policy revision |
| Invoice | Numbering (Law 7) | Invoice lines | Tax profile revision |
| Payment intent | Creation (0258) | Advance amount | Advance rule revision |
| Crew line | Booking | Crew rates | Coordination fee and overtime rule revision |

- Every snapshotted policy gets a `policy_revision_id` on the transaction. It points at an immutable revision
  row, so a report can always say which rules priced it.
- **Readers use the snapshot.** The audit found 16 call sites that calculate rental days with no day-start
  argument, so they silently use 06:00 (audit A001):
  - 9 read an existing booking and should use its stored `rental_day_start`.
  - 7 price or preset new work and should use the current, branch-resolved setting.

  That is the first P0 fix (CFG-04).
- Recalculating an existing booking under new policy uses a named, audited action, such as "Re-price under
  current rules". It is never a side effect of saving Settings. A booking that is not a draft follows the
  existing change-confirmed-booking path (0243).
- Operational safety settings (for example a stricter availability rule) may apply immediately to *new*
  reservations. They never re-price existing ones.

## 7. Policy builders and the one pricing engine

- **One engine per domain.** Pricing stays in `src/lib/pricingPipeline.ts`, with `src/lib/pricingStructures.ts`
  for duration tiles and rulesets. The server mirrors only what it must enforce. Today `calculate_advance_required`
  (0258) mirrors the advance rule. A mirrored rule gets a **parity test** that runs both on the same fixture
  table.
- **Rule tables, not code.** Each rule has: enabled, eligibility (product, category, client group, channel),
  method (percent, fixed, tile), value, priority, effective range, stacking group or exclusive, and whether
  approval is needed.
- **Deterministic order:** subtotal → eligible discounts in priority order → stacking cap → taxable → VAT →
  total → deposit (liability, outside the total) → advance. This is the existing 13-step order in
  `pricingPipeline.ts`. It is documented once and tested by the §2.8 reference case.
- **Simulator:** a read-only Settings panel that prices a sample booking under the draft and under the live
  rules. It shows each rule that fired and why. It runs the same engine. It never runs user-supplied JavaScript
  or SQL.
- **Payments and deposits:** the requirement, the calculation and any exemption are separate settings. A zero
  deposit or a disabled advance is a policy. It never bypasses ledger entries, refund authority or reconciliation.

## 8. Permissions and the module manager

- **Database first** (AGENTS.md, P2). A configurable permission is a row the database reads, as in
  `auth_manager_approvals_to_owner()` (0266). It is never a hidden button.
- **Capabilities:** view, create, edit, archive, approve, export, configure, per module, with scope (own,
  branch, all). The matrix maps onto the existing capabilities in `docs/PERMISSIONS.md`.
- **The Babin preset is today's effective grants:** nine roles and the current matrix. Nothing is broadened. A
  change that would widen money visibility is refused by the database (N-1), whatever a setting says.
- **Guards:** no self-escalation; no grant above the granter's own rank (P7); last-Owner protection; every role
  change audited.
- **Custom roles** conflict with P9 and N-6, which fix the nine-role enum. The safe design keeps the enum and adds
  *templates* or *per-staff overrides* layered on a base role. Whether to allow even that is decision CFG-D1.
- **Module manager:** a module switch controls server access (RPC and RLS read a `module_enabled()` function)
  *and* navigation. Turning a module off hides new entry points. History stays readable and exportable to roles
  that could read it before. Dependencies are checked first: turning off Crew is refused while Bookings
  require crew lines.

## 9. Presets, import and export

- **Babin default preset** = the values on `main` today, each linked to its ruling. CFG-16 generates it from the
  registry. It is never typed again by hand.
- **Export:** registry values plus policy tables as one versioned file, excluding secrets and contact numbers.
  **Import:** validated against the registry, shown as a diff, published as a draft (§5.1).
- **Reset** applies to one category, creates a new revision and requires Owner confirmation. A whole-system
  reset is not offered.

## 10. Decisions this contract cannot make (for Babin)

Each is recorded in `docs/OPEN_DECISIONS.md` §25 and indexed in `PLAN.md` §4.2 as O-31 to O-38 (CFG-D1 to CFG-D8). The roadmap
lists the safe default the build keeps until each is answered.

| ID | Question | Conflicts with |
|---|---|---|
| CFG-D1 | May the owner create custom roles or per-staff permission overrides, beyond the nine fixed roles? | P9, N-6 |
| CFG-D2 | May booking stages (Pack, Handover, Reset) be optional? | Forward-only, no-skip rule (`workflow.ts:38`, 0094), R-42 |
| CFG-D3 | Should discounts above a configured size need approval? | Law 10 (ungated discounts) |
| CFG-D4 | Which `managerApprovals` key is authoritative, and what is its default? (UI and DB disagree today, audit A022) | P3, N-3 |
| CFG-D5 | Is the recommended deposit (25%, minimum Rs 10,000) still a rule, or replaced by the per-product default deposit (R-24.4)? | R-24.4 |
| CFG-D6 | Which "configured but unused" settings should be wired, and which removed from the screen? (audit §4.1) | Law 16 |
| CFG-D7 | Is multi-currency or another calendar in scope at all? | Foundation product laws (NPR, BS + AD, lakh grouping) |
| CFG-D8 | Who may change money settings: Owner and Admin (today, B26), or Owner only? | B-1, N-2 |

## 11. Rules for every CFG pull request

1. Base on current `main`. Claim migration numbers in `docs/plans/MIGRATION_LEDGER.md` above the highest
   number claimed on any open release branch (0283 as of 12 Dec 2026).
2. Database first: migration plus `check:pglite` plus `check:lifecycle`, then UI (R-35, P2).
3. The preset reproduces today's behaviour exactly. A default-parity test proves it.
4. No PR both makes a value configurable *and* changes its value.
5. Every new key passes the six-point checklist (§3.2). Every rule table has RLS, an audit trigger and `retired_at`.
6. Tap budgets (R-39) apply to Settings screens too.
7. N-5: nothing is applied to live Supabase. Babin applies after a backup.
