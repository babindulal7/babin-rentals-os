# T12 · Back-end fixes from the skin audit (D31 to D35) — written 7 December 2026

**Status of this file:** written on 7 Dec 2026 from a cloud chat (W74: Claude writes documents, not code). Every card is `todo`. Updated the same day for Babin's answers to O-35 to O-39 (R-7.10 to R-7.14, R-3.8): T12-02's waiver part and T12-07's late-fee type are unblocked, and T12-08 is added as a post-launch card (O-41 answered A on 8 Dec, R-8.2). Lanes are suggestions; Babin assigns. The rules in each card come from Babin's answers of 3 Dec 2026, recorded in [`RULINGS-2026-12-03.md`](../../RULINGS-2026-12-03.md). Each card stands alone: an agent working in this repository cannot read the skin repository, so the audit IDs (G9-01 and so on) and the skin's acceptance IDs (H-G9-1 and so on) are given with their source. The audit is `sync/OS_AUDIT_G9_G12_2026-12-02.md` in `babindulal7/uiux-skin-bros`.

**Why this track exists:** the skin team's back-end audit (2 Dec 2026, read on 3 Dec) found the gaps below. Babin decided the rules on 3 Dec. Until these cards are built, the database and the screens behave as they do today. Sizes (S, M) are planning estimates written with the cards, not measurements. Every "today" fact below was read from the repository on 7 Dec, with grep or sed; nothing was run against a database.

**Order:** T1-19 first. It takes write rights off the views, and T12-03 and T12-06 change grants on objects that T1-19 also touches. Then T12-01 (deposits, High) and T12-03 (collateral, High). Then T12-05 (payments) and T12-06 (stock). T12-02 (settlement) follows T12-01. T12-04 can start now: it does not change the D28 lost-unit rules. T12-07 (approvals) can start now for every type; its late-fee type uses the waiver record of T12-02 (R-7.13). T12-08 (lost units) is a post-launch card (O-41 answered A, R-8.2). Where a T12 card and a T11 card compete for one lane, the T12 card goes first: `docs/plans/T11_UI_SKIN.md` §4 says launch P0 safety work outranks T11 on a shared lane.

---

### T12-01 · Deposit movements, balance cache and the skip gate (D31; G9-01 to G9-07)     status: todo · size: M · lane C · [go-live]
**What** —
1. Deposit movements are written only by Owner, Admin, Manager, Coordinator and Accounts. Coordinator keeps write access (R-3.1).
2. Nobody writes the balance columns of `security_deposits` directly. A security-definer function writes them. The balance trigger raises when it cannot find its deposit; it never does nothing silently (H-G9-1).
3. The close gate reads movement totals, not the balance cache (H-G9-2). Its collateral branch is re-checked against D33 (card T12-03).
4. The database skip gate reads the setting `allowDepositSkipOnClose` (R-3.1). Off refuses the skip; On accepts a Manager's skip and refuses a Technician's (H-G9-4).
5. The skip and reopen gates take the actor's role from the signed-in session, not from a field the client sends (H-G9-2).
6. Each movement's `handled_by` and `created_by` are bound to the signed-in user. A value sent differently is refused. An audit trigger covers `deposit_movements` (R-3.1; H-G9-5).
7. A trigger takes a row lock on the deposit and refuses a release that would take released plus applied above received (H-G9-3).

**Why** — audit G9-01 to G9-05 and G9-07 (3 Dec). A Coordinator movement the balance trigger cannot apply goes through with no error and the cache stays unchanged (G9-01). The balance columns can be written directly by four roles with no movement row (G9-02). The close gate reads the cache, so G9-02 satisfies it (G9-03). The skip and reopen gates accept a client-supplied `actor_role` (G9-04). Nothing caps a release; the race is not run (G9-05). Movement rows have no audit trigger, and their actor field is client-supplied (G9-07). The skin's G9-06 (the skip setting is read by the client only) is answered by R-3.1 and carded here as item 4.

**Where** — `supabase/migrations/0006_finance.sql` (`security_deposits` at line 237, `deposit_movements` at line 271); `supabase/migrations/0010_triggers_functions.sql` (audit triggers `trg_audit_payments` at line 126 and `trg_audit_security_deposits` at line 129; the balance function `sync_deposit_balances` at line 208; its trigger `trg_sync_deposit_movements` at line 247); `supabase/migrations/0018_manager_role_policies.sql` (the deposit policies at lines 75–92); the collateral branch of the close gate in `0181` (audit reference lines 503–517); `src/lib/settingsStore.ts` (line 249, `allowDepositSkipOnClose`, default Off); `src/actions/finance/settleDeposit.ts` (lines 216 and 240 send `handled_by: ctx.userId`); `src/actions/rentals/closeRental.ts` (the close gate's deposit read).

**Database** — one migration. Claim its number in `docs/plans/MIGRATION_LEDGER.md` at the first commit. T1-19 takes 0274 first, so take the next free number after it.

**Done when** —
1. a Coordinator movement insert is accepted; a Technician or Driver insert is refused, with and without `RETURNING`;
2. a direct UPDATE of a balance column is refused for every role;
3. the balance trigger raises when it cannot find its deposit;
4. a release that would take released plus applied above received is refused; of two sequential releases to the limit, the second is refused; the two-session concurrency test is written and marked **not run** until someone runs it;
5. with `allowDepositSkipOnClose` Off, the skip is refused at the database; with On, a Manager's skip is accepted and a Technician's is refused, even when the client sends `actor_role = 'Manager'`;
6. one audit row per movement, with the signed-in actor; a `handled_by` that differs from the session is refused;
7. `npm run check:pglite` and `npm run check:lifecycle` are green in one run (R-35).

**Needs** — none. The rules are answered (R-3.1). T1-19 is not needed: no view is touched.

### T12-02 · Settlement needs a recorded source (D32; G9-08; G13-02 waiver part)     status: todo · size: M · lane C · [go-live]
**What** — A settlement applies a damage amount only when it cites an approved damage finding (R-3.2). Accounts cannot apply a damage amount above the approval ladder (skin acceptance H-G9-6). A late fee is applied only when it cites a waiver row, which stores four things: staff, reason, approver and time (R-3.2). **The waiver part is answered (O-38 A, R-7.13): a new append-only waiver record, written through a secure function.**

**Why** — G9-08 (High): settlement applies a typed damage total and late fee with no approval record and no waiver row. G13-02 (High), the waiver part: the waiver is React state only, so the approver and reason are not stored, and settlement drops them.

**Where** — `src/actions/finance/settleDeposit.ts` and its test `src/actions/finance/__tests__/settleDeposit.test.ts`; any database function that settlement calls (find it with `grep -rn "settle" supabase/migrations`); `src/modules/inventory/DamageTab.tsx` for the inline message only.

**Database** — the check belongs in the database (B-1: the database decides). One migration for the waiver record (R-7.13): a new table that only gets new rows, written only through a security-definer function; the approver is the signed-in user, set by the function; no update or delete path (Law 3, N-4). Any change to the damage check goes in the same migration.

**Done when** —
1. a damage amount without an approved finding gives an inline error and writes no movement;
2. Accounts cannot apply a damage amount above the approval ladder;
3. a late fee without a waiver row is refused, and the waiver row stores staff, reason, approver (the signed-in user, set by the function) and time, and cannot be updated or deleted (R-7.13);
4. the existing settlement tests still pass.

**Needs** — T12-01 (same movement path). Item 3 needs nothing more: O-38 is answered (R-7.13).

### T12-03 · Collateral: who receives, returns and sees digits (D33; G12-02, G12-03)     status: todo · size: M · lane A · [go-live]
**What** —
1. Collateral insert and update are allowed to the six client-gate roles (Owner, Admin, Manager, Coordinator, Warehouse, Technician), within their branch. Driver and Accounts are refused at the database (R-3.3).
2. The masking view shows no identity digits to Floor and Driver (R-3.3; skin acceptance H-G12-2).
3. `returned_at` and `returned_by` are written only by the return path. Every change writes an audit row on `collateral_documents` (H-G12-3). A Driver's update of `returned_at` is refused.
4. TRUNCATE is revoked from `authenticated` on `collateral_documents` (R-3.3).

**Why** — G12-02 (High): collateral RLS admits every staff role in the branch; the client admits six; most staff see the last four digits. G12-03 (High): any staff role in the branch can set `returned_at`, which clears the collateral gate and can satisfy the deposit gate, with no audit row.

**Where** — `supabase/migrations/0181_collateral_deposit_id_card.sql` (the three policies at lines 52–77; column grants at lines 97–102; the view grant at line 136); `supabase/migrations/0201_fix_collateral_masking_chars.sql` (the masking view); the six-role rule and the Floor and Driver rule in `src/lib/rbac.ts` (audit reference lines 657–665; find it with `grep -n "collateral"`) and `docs/PERMISSIONS.md` lines 363 and 663.

**Database** — one migration. It changes grants on `collateral_documents_v`, which T1-19 also changes. **Land T1-19 first.**

**Done when** —
1. Driver and Accounts insert and update are refused; the six roles are accepted within their branch;
2. Driver and Floor views show no identity digits;
3. a Driver's update of `returned_at` is refused, and an allowed return writes exactly one audit row, with the signed-in actor;
4. `has_table_privilege` shows no TRUNCATE for `authenticated` on `collateral_documents`;
5. `npm run gates` is green.

**Needs** — T1-19 merged first. The rules are answered (R-3.3).

### T12-04 · Approval routing, damage approval and who sets a damage cost (D34; G13-01, G13-05, G13-06)     status: todo · size: M · lane A · [go-live]
**What** —
(a) One source for "Manager approvals go to the Owner" (R-22.8; default **ON**, R-3.4). The database setting `managerApprovalsToOwner` (migration `0266`) and the client setting `managerApprovalRouting` (`src/lib/settingsStore.ts`, default `standard` at line 515) read one source, with the database as the authority. The client reads it through the shared settings path, so a change on one device is seen on another (skin acceptance H-G13-1). The key is not in `DEVICE_LOCAL_KEYS` (line 563), and `getSetting` prefers a remote organisation value (audit reference lines 645–651). The fix must account for both.
(b) Admin stays out of damage approval (R-3.4). The database already refuses Admin: `auth_can_approve_damage` (migration `0057`) and the verification record V-3 in `docs/PERMISSIONS.md` both exclude Admin, and `src/lib/rbac.ts` lines 791–794 exclude Admin too. What is wrong is `docs/PERMISSIONS.md` line 500, which still lists Admin in tier 1. Correct that line so the document matches the code (B-3). The lost-unit charge is a damage finding, so the same exclusion applies (R-7.14, R-3.8).
(c) Only approval-ladder roles set `estimated_cost` on a damage finding, and only through a security-definer function (R-3.4). Money-blind roles cannot write it (Law 6).

**Why** — G13-01 (High): two keys and two defaults; the database routes to the Owner, and the client's role gates do not read it. G13-05 (Medium): `docs/PERMISSIONS.md` line 500 lists Admin in tier 1, while lines 53–55, V-3 and the code exclude Admin. G13-06 (High): any staff role can write `damage_findings.estimated_cost` on an unapproved finding; the column is hidden from reads only.

**Where** — `supabase/migrations/0266_manager_approvals_to_owner.sql` (header and setting); `supabase/migrations/0057_damage_approval_rank.sql` (`auth_can_approve_damage` at line 41; policy `damage_findings_approval_rank` at line 83); `supabase/migrations/0034_incident_and_crew_profile_policies.sql` (`damage_findings_all` at line 44, the policy that lets any staff role write the cost); `src/lib/settingsStore.ts` (lines 83, 515, 563, 736); `src/modules/settings/sections/ManagerApprovalRoutingCard.tsx`; `docs/PERMISSIONS.md` line 500.

**Database** — one migration (the cost write path and the setting read).

**Done when** —
1. the Settings card and the database read the same value; a fresh install shows ON; a change on device A is seen on device B;
2. with the setting ON, a Manager's damage approval is refused and the Owner's is accepted;
3. Admin cannot approve a damage finding; the client and the database agree at Rs 24,999 and at Rs 25,000 for each role (H-G13-5);
4. Warehouse, Technician and Driver cannot write `estimated_cost` on an unapproved finding (checked through the table, not the screen);
5. Owner and the approval-ladder roles still can;
6. `npm run gates` is green.

**Needs** — none. R-3.8 is written: it confirms that Admin is out of the lost-unit charge (item b). The Coordinator change is T12-08, a post-launch card (O-41 answered A on 8 Dec, R-8.2).

### T12-05 · Who records payments, and the dropped-payment queue (D35(a); G14-01, G14-02, G14-03)     status: todo · size: S · lane C · [go-live]
**What** —
1. Payments can be inserted by Owner, Coordinator and Accounts only. Admin and Manager are refused at the database (R-3.5).
2. A payment whose request is dropped is not queued for later replay. `recordPayment` passes `queueOnFailure: false`, the option the custody writes already use.
3. The database refuses a `received_by` that is not the signed-in user (G14-03; no decision needed).
4. Payments stay immutable: no edit path is added. Corrections are reversal rows (Law 4).

**Why** — G14-02 (Medium): the database admits Admin and Manager to record payments. The client (`src/lib/rbac.ts` lines 710–713) and V-18 do not. `docs/PERMISSIONS.md` line 371 says they may. Babin's answer is the stricter set. G14-01 (High): a payment the screen reports as "not recorded" can still be written later from the queue, because `recordPayment` passes no `queueOnFailure` option. G14-03 (Medium): `received_by` is client-supplied and not bound in the database.

**Where** — `supabase/migrations/0018_manager_role_policies.sql` (`payments_insert`, lines 50–56); `src/actions/finance/recordPayment.ts` (the insert at line 375, `idempotentInsert('payments', …)`; `received_by: ctx.userId` at line 398; no `queueOnFailure` option); `src/lib/dataAccess.ts` (the option at lines 152 and 162; its use at lines 174 and 182–185; the custody rule of 21 Sep 2026 is the pattern).

**Database** — one migration for the policy and for `received_by`.

**Done when** —
1. Owner, Coordinator and Accounts can insert a payment; Admin and Manager are refused at the database;
2. with a dropped network request, the action reports "not recorded" and leaves no queued mutation;
3. a `received_by` other than the signed-in user is refused;
4. no edit path to payments is added;
5. `npm run gates` is green.

**Needs** — none.

### T12-06 · Restock quantity and temporary stock (D35(b), (c), (d); G15-01 to G15-03)     status: todo · size: M · lane C · [go-live]
**What** —
1. Restock quantity may be changed by Owner, Admin and Manager only (R-3.6).
2. Temporary stock: nobody deletes it; reads and writes are limited to the signed-in user's own branch; TRUNCATE is revoked from `authenticated` (R-3.7).

**Why** — G15-01 (Medium): `restock_consumable` checks only that the caller is staff. G15-02 (High): `temporary_stock_v` has no role or branch condition. G15-03 (High): DELETE is allowed across branches and nothing rejects it.

**Where** — `supabase/migrations/0239_consumables_pricing_restock_and_low_stock.sql` (function `restock_consumable` at line 778; the staff-only check at line 812; its grants at lines 900–901); `supabase/migrations/0253_temporary_stock_from_partners.sql` (policies `temporary_stock_select` and `temporary_stock_modify` at lines 56 and 61; view `temporary_stock_v` at line 74); `supabase/migrations/0272_partner_stock_read_contract.sql` (written, **not applied**: it creates `partner_stock_read_v`, which the client reads).

**Database** — one migration. **Order:** T1-19 first. Migration 0272 must be applied by Babin, after a backup, before the client's partner-stock read is switched to `partner_stock_read_v` (N-5).

**Done when** —
1. Warehouse, Technician, Driver, Coordinator and Accounts are refused by `restock_consumable`; Owner, Admin and Manager are accepted;
2. a DELETE on `temporary_stock` is refused for every role;
3. a Warehouse user cannot read or write another branch's temporary stock;
4. `has_table_privilege` shows no TRUNCATE for `authenticated` on `temporary_stock`;
5. `npm run gates` is green.

**Needs** — T1-19 merged first; 0272 applied before the client switch.

### T12-07 · Approvals inbox: a decision must change the record (T5-10; G13-03, G13-04)     status: merged — code on `main` since 16 Dec (`358e9bfe`, via #656); its migration 0303 waits for live batch 2 (N-5) · size: M · lane B · [go-live]
**What** —
1. Approve and decline change the record the approval is about, through an action with the permission check and a `client_uuid`. Each leaves an audit row.
2. Each approval type is listed with the record it changes. A type with no such record is listed as "needs a ruling" and is not built.
3. Decline keeps its rule: a reason of at least 10 characters.
4. The inbox reads late-fee waivers as well as damage findings (H-G13-4). When a read fails, a live build shows an inline error, not sample approvals.

**Why** — T5-10 is marked done, but `approveApprovalItem` (line 371) and `declineApprovalItem` (line 423) in `src/lib/queries/approvals.ts` change an in-memory list. Approve writes one `audit_events` row when connected. Decline writes nothing. Neither changes the damage finding or waiver the approval is about. The inbox reads damage findings only and falls back to sample data when the read fails (G13-03, G13-04).

**Where** — `src/lib/queries/approvals.ts`; `src/modules/approvals/ApprovalsInbox.tsx`; the record of each approval type (damage findings, late-fee waivers, and the others T5-10 lists).

**Database** — as each type needs. The late-fee waiver type uses the waiver record of T12-02 (R-7.13).

**Done when** —
1. for each approval type, after approve the underlying record reads back as approved, and after decline as declined with the reason, read back from the database and not from the list;
2. an Owner-only item never shows an approve button to a Manager (T5-10's own rule);
3. with the read failing, the inbox shows an inline error and no sample rows; sample data appears only in mock mode;
4. a refused approval shows an inline error and no success message;
5. `npm run gates` is green. Leave T5-10's status for Babin to change after this check.

**Needs** — T12-02's waiver record, for the late-fee type only. The other types can start now.

### T12-08 · Lost units: Mark found and the lost-unit flow (D28, D26; R-3.8)     status: after launch — O-41 answered A on 8 Dec (R-8.2) · size: after launch · lane A
**What** — Nothing is built before launch (O-41 answered A, R-8.2). When it is built, it does the following:
1. Coordinator may mark a lost unit found, as the skin allows it (R-3.8). The skin's list is Owner, Admin, Manager, Coordinator, Warehouse and Technician. The card checks the app's current list for each of those roles and adds only what is missing. No other role is added (B-1).
2. A lost-unit state in the database with "found" and "charge settled", and a booking that stays On rent until one of them (`ux1/CHANGE_LOG_r129-uxm-D26.md` in the skin repository). Today the app records a lost unit as a damage finding (`src/actions/rentals/floorVerb.ts` line 448).

**Why** — D28 (the 2 Dec answers, recorded in R-3.8) and the skin's lost-unit flow (skin handoff G6 and G7).

**Where** — `src/actions/rentals/floorVerb.ts` (the damage finding raised on Return, lines 448 and 1829); `src/lib/rbac.ts` (the Mark found permission, which the app does not have yet); `docs/PERMISSIONS.md` (a new row, if one is added, with the T-1 fixture in the same commit, B-3).

**Database** — a migration only if the state is built. Sized after launch.

**Done when** — after launch: a sizing note approved by Babin; then the card's own tests. Until then nothing changes.

**Needs** — after launch (O-41 answered A, R-8.2). After T12-04 merges (both edit `docs/PERMISSIONS.md`).

---

## Not in this track (recorded so nothing is lost)


- **D28, lost-unit roles (2 Dec 2026):** answered. Babin's 2 Dec answers were "Match Skin for both": Coordinator keeps Mark found, and Admin may charge a lost unit. On 7 Dec, Admin may not charge a lost unit (O-39 A, R-7.14), and the OS ruling is R-3.8 in `RULINGS-2026-12-03.md`. Coordinator's Mark found needs a lost-unit state the app does not have. Whether to build it before launch is O-41; card T12-08 waits for that answer. No other card changes the lost-unit rules.
- **G12-04, writable views (P0-08):** card T1-19, not this track. The finding is `docs/security/VIEW_WRITE_GRANTS_2026-12-07.md`.
- **G12-05, `return_notes`:** the collateral list selects a column that no schema defines, so it can show a false "Failed to verify" message. The skin says its removal needs no decision (H-G12-5). Not carded yet: a one-line card can follow when a lane is free.
- **G12-01:** a verified control (Accounts cannot write gear returns or scan events). Nothing to build.
- **Live state:** none of these cards was checked against the live database. The live migration history was read on 7 Dec (`docs/security/VIEW_WRITE_GRANTS_2026-12-07.md`, section 7). It lists several migrations as applied that `docs/plans/MIGRATION_LEDGER.md` marks "written, not applied", and it lists 0057, 0058 and 0065, which the ledger has no row for. Babin confirms the real state before any batch is applied (N-5).
