# CFG implementation roadmap — CFG-02 to CFG-18

**Status: PROPOSAL — NOT YET APPROVED.** Written 12 Dec 2026 by the CFG-01 audit. It schedules nothing against
`PLAN.md` until Babin accepts it. The current phase in `PLAN.md` (go-live tracks and the Dec 11 release) keeps
priority. CFG work that touches the same files waits for that release to merge.

**Inputs:**

- Contract: [`docs/architecture/CONFIGURATION_FIRST.md`](../architecture/CONFIGURATION_FIRST.md)
- Evidence: [`docs/audits/CONFIGURATION_COVERAGE.md`](../audits/CONFIGURATION_COVERAGE.md). IDs such as A001 and
  H001 refer to its matrix

**Status words** (from the brief): `AUDITED` · `IMPLEMENTED` · `VERIFIED` · `BLOCKED` · `NOT STARTED`.
Nothing below is implemented. No completion percentage is claimed; `npm run completion` is the only source
of one (R-29).

---

## 0. Owner direction, 20 Dec 2026: centralized administration (AUDIT, nothing built)

The owner asked for staff, roles, permissions, branch access, approval authority and business policy to be
configured inside Babin Rentals OS, so that ordinary business settings need no code change, migration or PR.
This section is the audit that must come before any build. It is a planning record, not a ruling on the
build. It changes no permission, law or database object. Static reading of `main` at `1640ec70e`, 20 Dec 2026.

### 0.1 What exists today

| Requested area | Existing code or schema | Gap |
|---|---|---|
| Staff directory and profiles | `users` (0007) already holds `employee_code` (unique), `full_name`, `email`, `mobile`, `department`, `branch_id`, `warehouse_id`, `is_active`; `staff_directory_v` (0067, closed to Client and anon, 0148) | One role per user (`primary_role`, not an array). Missing from every migration: job title, reporting manager, working schedule, weekly holidays. |
| Invite and create staff | Not built in any screen. `users_insert_admin` (0120) lets Owner and Admin insert a row, but no screen uses it, and a sign-in identity needs the service key (an Edge Function), per the `StaffDirectory.tsx` header | Creation with a sign-in account needs an Edge Function. Not built. |
| Suspend and reactivate | Built: `set_staff_active` (0101) and the deactivate action in `StaffDirectory.tsx`, Owner only. Refuses to deactivate the last active Owner (read in 0101). | No reason field. Deactivation does not revoke the sign-in account (0101's own comment); `auth_user_role()` resolves a deactivated user to Client, so database access stops, but the session itself is not revoked. |
| Session revocation | Revoke terms appear in 0066 and 0156 (found by search; behaviour not read) | Needs reading and a test for "immediate revocation" in a live session. Not verified. |
| Roles and permissions | `rbac.ts` (1,276 lines): fixed role sets and `checkCapability`; DB helpers `auth_is_*` (PERMISSIONS §9) | Nine fixed enum roles (P9, N-6). No custom roles, no per-person override, no matrix stored as data. The settings matrix is read-only by design (PERMISSIONS §11). |
| Branch assignment and grants | `branch_id` on `users`; operation grants (0171, 0172) | Grants are issued and revoked by Owner or Admin; no UI owner-facing matrix. |
| Approval thresholds | Documented ⭐ values in PERMISSIONS §6.1 and §13 (expense Rs 25,000; purchase Rs 50,000; maintenance Rs 25,000; damage or write-off Rs 25,000 for Owner). `decideApproval.ts` and the approvals query. | No threshold table in any migration. Values exist only as documentation and code literals. |
| Business policy settings | `settings` table (0158), `settingsRegistry.ts` (257 lines), `settingsStore.ts` (912 lines), revisions and reasons (0297), server contract (0293) | CFG-03 is partly built; 0293 and 0297 were unapplied on 12 Dec and must be re-read before anything is claimed. Nine keys are unwired (CFG-D6). |
| Feature controls | No feature-flag table in migrations or `src`. The Rental Intelligence pilot gate is a hard-coded role array in `Today.tsx` and `BookingDetail.tsx`, shipping Off (R-1219.19). | Nothing central. Enabled state, allowed roles, branches, description and history are all absent. |
| Audit trail | `audit_events`; append-only for everyone, Owner included (P6) | Usable for permission history, but no permission-change event type is defined yet. |

### 0.2 Binding limits the configurable layer must not cross

These are already law. A configurable setting cannot override any of them, and the build must enforce them in the
database, not only in the UI:

- **Money-blind roles stay money-blind (Law 6, N-1, P4).** `Warehouse`, `Technician`, `Driver` and `Client` never gain
  a money capability through configuration.
- **Owner-only list stays code-fixed (PERMISSIONS §6.2, N-2).** No configurable grant reaches those ten items.
- **No delete verbs (P5, Law 3).** Configuration can add Archive, Void, Reverse or Deactivate, never Delete.
- **Immutable financial and audit rules (Laws 4, 5, 7, 8).** Invoice numbering, payment settlement, deposits as
  liabilities, and the audit trail are outside the configurable set.
- **Enum roles are not renamed or dropped (N-6).** Custom roles are new rows, not enum values.
- **Owner recovery access cannot be removed.** The last active Owner cannot be deactivated or have authority reduced
  through any configurable path. This is a protected requirement and is built without asking the owner.
- **Users cannot grant themselves authority.** Only Owner (and Admin below Owner, PERMISSIONS §6.1) can change a
  grant, and a grant ceiling is checked server-side.

### 0.3 Migration and PR collisions found in the audit (to resolve before new migrations)

| Finding | Where | Note |
|---|---|---|
| Two migrations numbered `0188` on `main` | `0188_smart_reservation_holds.sql`, `0188_staff_renting_gear.sql` | Only duplicate prefix left in the folder. Applied history must not be rewritten. Check `schema_migrations` read-only before renumbering. |
| `0322` claimed twice | PR #668 adds `0322_law6_clients_credit_guard.sql`; PR #669 adds `0322` and `0323` | Renumber the unapplied one. Do not change a migration that is applied. |
| PR #668 changes two migrations already on `main` | `0319_client_message_events_hardening.sql`, `0321_law6_money_write_guard_and_id_verification.sql` | Editing a file on main is rewriting history unless neither file is applied. Confirm with a read-only check before merging. |
| PR #672 adds `0324` | `0324_os03_money_and_availability_fixes.sql` | Sits after the 0322 and 0323 collision. |
| #670 reverts #666; #671 restores the pilot gate on top | Both touch `rbac.ts` and `settingsStore.ts`, as do #668, #669 and #672 | Five open drafts touch the same two files. Consolidate into one ordered integration, per the owner's direction. |

**Resolved 20 Dec on PR #669 (consolidation of #668, #669, #672 and #674):** `0322_law6_clients_credit_guard.sql` (#668, applied to staging) keeps 0322. #669's invoice numbering is now `0323`, its credit notes, client ID and PAN `0324`, #674's collateral row scope `0325`, and #672's Coordinator delivery booking `0326`. #669's own O-71/O-72 sections were dropped because #668's edit of 0321 carries them. #670 and #671 are not part of this consolidation.

No open PR has an approval (`reviewDecision` empty). None is merged by this audit.

### 0.4 Proposed build order (not started; gated on the decisions in §0.5)

1. **Reconcile PRs and migration numbers** (read-only DB check first; then one integration branch in dependency order).
2. **Staff profile and roster:** a staff-profile table with job title, department, employee ID, phone, reporting manager
   and branch; `users` stays the auth record. Titles stay separate from security roles.
3. **Permission data layer:** a capability catalogue table generated from `rbac.ts`; system-role defaults seeded as rows;
   custom roles and per-person overrides as additional rows, checked by the same database helper that RLS uses, with the
   ceiling from §0.2 enforced in SQL. `rbac.ts` reads the data but keeps the fixed Owner-only and money-blind sets.
4. **Approval thresholds table** seeded from the ⭐ values in PERMISSIONS §6.1, read by `decideApproval` and the
   database. A threshold with no value is "Owner only".
5. **Policy settings and feature controls** on the CFG-03 contract, with revisions and effective dates (CFG-15).
6. **Permission-change history**, and session revocation tested against a live session.

Every step needs `check:pglite` and `check:lifecycle` green in the same run (R-35) before a migration is called verified.
No step applies a migration to live (N-5).

### 0.5 Decisions the owner must answer (recorded in `docs/OPEN_DECISIONS.md`, indexed as O-82 to O-86)

Until each is answered, the build keeps the ⭐ default shown.

## 1. Package status

| Package | Deliverable | Depends on | Priority | Status | Evidence |
|---|---|---|---|---|---|
| CFG-01 | Audit, coverage matrix, invariants, contract, this roadmap | — | P0 | **AUDITED** (static only; §6) | `docs/audits/CONFIGURATION_COVERAGE.md` |
| CFG-02 | Registry metadata, reusable controls, consumer test, search metadata | CFG-01 | P0 | **IMPLEMENTED (metadata + tests), not VERIFIED** — `src/lib/settingsRegistry.ts`; controls and search wiring wait for the Dec 11 release (`settingsSearch.ts`) | branch `claude/cfg-next-20261212`; vitest not run |
| CFG-03 | Server allowlist and bounds, `expected_revision`, reason, per-key edit capability, fail-closed reads | CFG-02 | P0 | **Partly IMPLEMENTED:** allowlist and bounds (0293, unapplied); server-read keys follow server default; revisions with stale-save refusal and optional reason (0297, unapplied). Screens: Keep theirs / Save mine after a refusal, per-setting History, "Not active yet" rows. Still to do: per-key edit capability (CFG-D8); reason field in the UI (CFG-D13) | — |
| CFG-04 | Rental period engine: snapshot threaded to every reader (A001); availability rule in SQL (A021); duration modes | CFG-03 | **P0** | **Partly IMPLEMENTED:** A001 readers and wizard fixed; booking limits (0296, Settings › Operations rules) with inline fix in New Rental; rental-day guidance reads the configured start. Still to do: A021 in SQL, CFG-D9 to CFG-D12, duration modes | — |
| CFG-05 | Pricing rule builder on the existing structures and rulesets (T001); simulator | CFG-03, 04 | P0 | NOT STARTED | — |
| CFG-06 | Advance, deposit, credit and payment policy (H001, H002, A005) | CFG-03, 05; CFG-D5 | P0 | NOT STARTED | — |
| CFG-07 | Workflow templates and optional operational steps | CFG-03, 04; **CFG-D2** | P1 | BLOCKED (decision) | — |
| CFG-08 | Permission matrix, role arrays routed through `rbac.ts` and `auth_can_*` (H016) | CFG-03; **CFG-D1, CFG-D4** | P0 | BLOCKED (decision) for custom roles. Consolidation of role arrays is not blocked | — |
| CFG-09 | Inventory, warehouse, maintenance policies; business hours and holidays (M012); photo minimum (A025, H012) | CFG-04, 07, 08 | P1 | NOT STARTED | — |
| CFG-10 | Clients, memberships, credit defaults (T005, T009, A007) | CFG-05, 06, 08 | P1 | NOT STARTED | — |
| CFG-11 | Portal and online booking settings: price visibility, booking window, approvals | CFG-04, 05, 06, 08; N-7 | P1 | NOT STARTED | — |
| CFG-12 | Notification policies and templates (T006) | CFG-03, 08 | P1 | NOT STARTED | — |
| CFG-13 | Module manager with server enforcement (M011) | CFG-03, 08 | P1 | NOT STARTED | — |
| CFG-14 | Documents, numbering prefixes for future numbers (H013), tax profiles (M013) | CFG-03, 05, 08; accountant | P1 | NOT STARTED | — |
| CFG-15 | Policy revisions, draft/publish, effective dates, rollback, revision ids on transactions | Designed with CFG-02/03. **Required before any transaction-affecting key ships** | P0 | NOT STARTED | — |
| CFG-16 | Setup wizard, Babin preset file generated from the registry, validated import | CFG-02, 03, 15 | P2 | NOT STARTED | — |
| CFG-17 | Cross-device fan-out, offline cache rules, conflict handling (F-5, F-6) | CFG-03, 15 | P0 before release | NOT STARTED | — |
| CFG-18 | Full security, financial, functional, migration and browser acceptance | All relevant | Release gate | NOT STARTED | — |

## 2. Order of work

```text
Dec 11 release merges ─┐
                       ▼
CFG-02 registry ──► CFG-03 server contract ──► CFG-15 revisions (design lands with 03)
                                   │
          ┌────────────────────────┼─────────────────────────┐
          ▼                        ▼                         ▼
   CFG-04 rental period     CFG-08a role-array         CFG-17 sync rules
   (A001 fix first)         consolidation (no
          │                 behaviour change)
          ▼
   CFG-05 pricing ──► CFG-06 payments ──► CFG-10 clients ──► CFG-11 portal
          │
          └─► CFG-14 documents/tax (accountant)

Blocked until Babin answers: CFG-07 (D2), CFG-08b custom roles (D1), CFG-06 deposit rule (D5)
Later: CFG-09, CFG-12, CFG-13, CFG-16 → CFG-18 acceptance
```

**One small fix can go first, before CFG-02, because it changes no policy:** A001's 9 existing-booking readers
(coverage §5) should use the booking's stored `rental_day_start`. This only makes existing screens agree with
BookingDetail. It is the brief's own regression scenario, and the fix stays inside the rentals module. It needs
Babin's go-ahead as a narrowly scoped PR (brief §10).

## 3. First pull requests, sized small

Each PR is one lane, one worktree, and a clean diff from current `main`. The migration numbers below are
placeholders. Claim them in the ledger on top of 0283 first.

| # | PR | Files owned | Migration | Acceptance |
|---|---|---|---|---|
| 1 | **A001 snapshot readers.** Pass `booking.rental_day_start` into Packing, Return, Handover, Evidence, hover loaders, rental reports, BookCrewFlow and bookCrew. Replace the `?? 360` literals with the preset constant | `src/modules/rentals/{Packing,Return,Handover,Evidence}Workspace.tsx`, `src/lib/smartHoverLoaders.ts`, `src/lib/queries/rentalReports.ts`, `src/modules/crew/BookCrewFlow.tsx`, `src/actions/crew/bookCrew.ts`, `src/lib/queries/quoteEditor.ts` | none (column exists, 0238) | A booking at 08:00 → next day 08:00 with a stored 08:00 boundary shows 1 day on every screen; with a 06:00 boundary it shows 2 days. Fixtures at 05:59, 06:00, midnight and the 06:00→08:00 setting change. A unit test fails if a booking-context file calls `rentalDaysBetween` with 2 arguments |
| 2 | **Registry metadata (CFG-02).** Add `category`, `aliases`, `scopes`, `money`, `editCapability`, `consumers`, `serverValidated`, `failMode`, `preset` to `SettingSpec`. Test that every `consumers` entry imports the key. Mark the 9 unwired keys `consumers: []` and render them read-only "not yet active" until CFG-D6 | `src/lib/settingsStore.ts`, new `src/lib/settingsRegistry.test.ts`, Settings section notes | none | Default parity snapshot of all 32 values. The consumer test fails on today's 6 false "Read by" notes before the fix |
| 3 | **Server contract (CFG-03).** `settings_definitions` generated from the registry; `set_setting(p_key, p_value, p_location, p_client_uuid, p_expected_revision, p_reason)`; bounds; per-key capability | `supabase/migrations/02xx_settings_definitions.sql`, `src/lib/settingsSync.ts`, `src/lib/queries/settings.ts` | 1 | `check:pglite` + `check:lifecycle` green in the same run. Unknown key refused; VAT 500 refused; stale revision refused; Warehouse cannot read money keys; Admin and Owner behaviour unchanged |
| 4 | **Fail-closed reads (CFG-03/17).** No shared value from `localStorage`; invalid rows surface as "needs attention"; money and availability writes refuse while unknown | `src/lib/settingsStore.ts`, `src/lib/settingsSync.ts` | none | Two-device test: device B never applies device A's stale local copy |
| 5 | **Approval routing (A032)** after CFG-D4. One key through `set_setting`, read by both the UI and 0266 | `ManagerApprovalRoutingCard.tsx`, `ExtendRentalModal.tsx`, `ApprovalsInbox.tsx`, migration | 1 | Manager sees the Approve button exactly when the database allows it, in both modes |
| 6 | **Advance policy (CFG-06, H001).** Policy table plus SQL and TS readers; parity fixture table; revision id on the payment intent | `pricingPipeline.ts`, `0258`'s function (redefined in a new migration), new table | 1 | Preset reproduces ≤ 5,000 / ≤ 10,000 / 50% exactly on a 50-row fixture; changing the policy leaves existing intents unchanged |

## 4. Owner decisions (CFG-D1 to CFG-D8)

Full text in `docs/OPEN_DECISIONS.md` §26. Indexed in `PLAN.md` §4.2 as O-45 to O-52. The ⭐ default is what
the build keeps until Babin answers. **Every default is today's behaviour.**

| ID | Question | Recommended | Alternatives | ⭐ Default until answered |
|---|---|---|---|---|
| CFG-D1 | Custom roles or per-staff overrides beyond the nine fixed roles? | Per-staff **restrictions** only (remove a capability from a person); never grants above their role | (a) nine fixed roles, no change; (b) full custom roles (needs a P9/N-6 ruling) | Nine fixed roles |
| CFG-D2 | May Pack, Handover or Reset be optional? | Keep the core stages fixed (Rentman does the same). Make checklist *items* inside a stage configurable | (a) no change; (b) skippable stages through supported transitions with the same inventory effects | No skipping |
| CFG-D3 | Should large discounts need approval? | Optional threshold, off in the Babin preset | (a) Law 10 unchanged; (b) always gated | Ungated (Law 10) |
| CFG-D4 | ~~Approval routing: which key, and which default?~~ | **Answered by R-22.8:** `managerApprovalsToOwner`, on. Fixed 12 Dec 2026 | — | — |
| CFG-D5 | Recommended deposit 25% / min Rs 10,000, or the per-product default deposit (R-24.4)? | Per-product default; retire the 25% rule | Keep both, with a stated order | Both as today |
| CFG-D6 | The 9 unwired settings: wire or remove? | Wire `packingPhotosRequired`, `paymentTermsDays`, `crewCoordinationFeeRupees`. Make `passwordPolicy` read-only and accurate. Remove `dateFormat`, `decimalPlaces`, `packingTreeGrouping` until designed. Hold `evidenceRetentionDays` and `latePaymentPercentPerMonth` for legal/accountant input | Wire all | Shown read-only as "not yet active" |
| CFG-D7 | Multi-currency or other calendars in scope? | Not now; NPR and BS+AD stay product laws | Plan for a later SaaS phase | Not in scope |
| CFG-D8 | Who may change money settings? | Owner only for tax and advance; Owner and Admin for the rest | Owner and Admin for all (today, B26) | Owner and Admin (B26) |

## 5. Acceptance for every package (from the brief §8)

For each setting, before it is marked `VERIFIED`:

- **Values:** default parity; valid, invalid and boundary values; enable and disable; save, reload and a second
  device.
- **Access:** authorised and unauthorised read and write (UI *and* direct RPC/PostgREST); server/client parity.
- **History:** historical bookings, quotes and invoices unchanged; audit row present; scope precedence;
  concurrent edits refused; offline behaviour; dependency checks; rollback creates a new revision.
- **Screens:** 375, 820 and 1440 px (plus the project's existing breakpoints); keyboard, focus, touch targets,
  contrast, loading, errors, dirty state, save feedback.
- **Gates:** the local gates in `PLAN.md` §6.4 on the exact commit; `check:pglite` + `check:lifecycle` for every
  migration (R-35); required CI checks on the exact PR head on the self-hosted runners (R-9.9).
- **Receipt:** SHA, runner, command, exit code, test counts, artifact paths, limits. A reviewer compares code and
  behaviour independently.

## 6. What CFG-01 did and did not verify

| Claim | Verified how |
|---|---|
| Counts and matrix rows | Static reading of `main@bcc9b80`; every consumer file opened; commands in coverage §9 |
| Branch state | `git fetch` of named branches; diff against `main` |
| Vendor capabilities | Official Booqable and Rentman help pages, read 12 Dec 2026 (coverage §8) |
| **Not verified** | Typecheck, lint, unit tests, `check:pglite`, `check:lifecycle`, browser behaviour. No `node_modules` and no package network in this session. Open PRs #594–#598 (GitHub API 404 from this session) |

## 7. Proposed addition to agent instructions

Following `docs/AGENT_WORKFLOW.md` (tool files point to it and must not contradict it), the addition belongs in
`AGENT_WORKFLOW.md`, not in a new instruction file. Proposed text, for Babin to merge or reject:

> **Configuration-first (proposal, CFG-01).** A business choice — a rate, tier, window, threshold, optional step
> or approver — is a registry setting or a policy-table row, not a constant. Before adding one, check
> `docs/audits/CONFIGURATION_COVERAGE.md` and the contract in `docs/architecture/CONFIGURATION_FIRST.md`. A
> setting is done only when it is persisted, validated on both sides, read by every consumer, audited,
> permissioned by the database and tested. Never ship a control that saves but does nothing. Making a value
> configurable never changes its value; the Babin preset keeps today's figure. Invariants in contract §2.1 are
> never toggles.

`CLAUDE.md` and `AGENTS.md` need no change. They already point to `AGENT_WORKFLOW.md`.
