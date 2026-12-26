# RC-21 Security verification (FIX-03, FIX-06)

22 Dec 2026, candidate `claude/project-thread-5div6q`. An independent reviewer (Agent B) audited payments and the RC-19 repairs on `rc19/security-remediation-20261222` at `d6abf5d4` in a separate worktree, with runnable PGlite repro scripts. A second agent fixed the confirmed defects in 0346 to 0349; the reviewer's findings and the fix status are below. All PGlite only: Supabase JWT, PostgREST and real storage grants are not proven here.

## Fix status

| ID | Severity | Fixed in | Regression test | Status |
|---|---|---|---|---|
| AGB-01 deposit balance columns writable | P1 | 0346 | lifecycle L170 | Fixed |
| AGB-02 expense self-approval paths | P1 | 0346 | lifecycle L171 | Fixed |
| AGB-03 evidence never locked on close | P1 | 0347 | lifecycle L172 | Fixed |
| AGB-04 evidence anchor across branches | P2 | 0347 | lifecycle L173 | Fixed |
| AGB-05 approved purchase content changeable | P1 | 0348 | lifecycle L175 | Fixed |
| AGB-06 approver identity forgeable | P2 | 0348 | lifecycle L174 | Fixed |
| AGB-07 floor staff un-approve | P3 | 0348 | lifecycle L176 | Fixed |
| AGB-08 allocation to a cancelled booking | P1 latent | 0349 | lifecycle L177 | Fixed: intent stays paid, unallocated, refund required |
| AGB-09 advance before invoice never counted | P1 latent | 0349 | lifecycle L178 | Fixed |
| AGB-10 reversal not audited, actor forgeable | P2 | 0349 | lifecycle L179 | Fixed |
| AGB-11 manual payment `received_by` forgeable | P2 | 0349 | lifecycle L180 | Fixed |
| AGB-12 suspended staff resolve to a client | P2 | 0349 | lifecycle L181 | Fixed for staff rows; the inactive-row role itself is O-105 |
| AGB-13 refund RPC reads a missing column | P3 | 0349 | 0349 post-condition | Fixed |
| AGB-14 void-invoice aal2 bypass arm | P3 | 0349 | lifecycle L182 | Fixed (no live attack; 0193 already refused it) |
| AGB-15 PERMISSIONS.md deposit release row | P3 | doc | T-1 fixture | Fixed |
| AGB-16 provider ref replay across intents | P3 latent | 0349 unique index | 0349 post-condition | Fixed; 0349 refuses to apply if duplicates exist |
| AGB-17 online receipt attribution | P3 latent | — | — | Open, needs a system user (no ruling) |

Each step is in `scripts/e2e-lifecycle.mjs`. AGB-13 and AGB-16 are covered by the 0349 post-conditions and its unit test. Negative proof: 138/150 lifecycle steps pass with 0346 to 0349 removed, so the new steps fail without the fixes.

## Owner decisions raised (not guessed)

OD-1 → **O-100**, OD-2 → **O-101**, OD-3 → **O-102**, OD-4 → **O-103**, OD-5 = **RC19-6** (already open), OD-6 → **O-104**, OD-7 → **O-105**. Full text: `docs/OPEN_DECISIONS.md` §31.

## Not fixed, recorded

- A booking's `client_id` stays editable by staff who can edit the booking.
- Floor staff can move a purchase request from Approved to Cancelled.
- A closed booking can still take a new, unlocked evidence file (0347 locks existing files at close).
- The 0346 deposit guard trusts `pg_trigger_depth() > 1` for the sync path.
- Provider signature verification: no code exists because online payments are on hold (pay-verify always returns 503). Must be reviewed before online payments are turned on.

## Nine roles

Owner, Admin, Manager, Coordinator, Warehouse, Technician, Accounts, Driver and Client are covered at the database level by `scripts/rc19-security-negatives.mjs` (121/121 on the RC-19 line) and the permission map (90/90 capabilities mapped). **Nine-role browser acceptance is not done** (see `RC-21-BROWSER-ACCEPTANCE-MATRIX.md`).

---

## Reviewer report (verbatim)


- **Reviewed:** `origin/rc19/security-remediation-20261222` at `d6abf5d4f9753c1b9e582afdef56e9532a404af5` (detached worktree). PR #688 branch `origin/claude/purchase-threshold-0334-20261222` at `05fa3625` (its migration 0334 applied on top of `d6abf5d4` in PGlite).
- **Date:** 22 Dec 2026.
- **Method:** I read the code and ran local PGlite only. Nothing was pushed, and no hosted database, browser or live service was touched. The repro scripts are in `/home/user/agentb/agentb-repros/` (not committed). Each one rebuilds the full migration chain (prelude + 332 files), seeds as superuser, then acts as `authenticated` with `app.current_user_id` and `request.jwt.claim.sub` set. That is the same role switch as `scripts/rc19-security-negatives.mjs`.
- **Gates run on `d6abf5d4`:** `npm run check:pglite`: 332/332 applied, all gates green. `node scripts/e2e-lifecycle.mjs`: 130/130 green. `scripts/rc19-security-negatives.mjs`: 121/121. These gates pass, but the defects below are outside what they test.
- **Labels:** **R** = confirmed, reproduced (command and result shown). **Read** = confirmed by reading, not executed. **S** = suspected.

## Findings

| ID | Sev | Area | Evidence (file:line) | Reproduction and result | Expected behaviour | Suggested bounded fix |
|---|---|---|---|---|---|---|
| AGB-01 (R) | P1 | Deposit release, RC-19.5 bypass | lifecycle L170 | `node repro-0333.mjs`. Admin, Manager, Coordinator and Accounts each insert a `Released` movement: **refused**. Each runs `update security_deposits set refunded_amount = received_amount`: **affected=1**, held balance 1000 → 0, with no movement row. | Only the Owner can reduce a held deposit. Balance columns are derived from movements only. | Revoke UPDATE on `received_amount, refunded_amount, applied_amount, pending_amount, required_amount, booking_id, client_id` from authenticated, or add a BEFORE UPDATE trigger that refuses changes to them unless `pg_trigger_depth() > 1` (the `sync_deposit_balances` path). Add a D-DEP-2 negative. |
| AGB-02 (R) | P1 | Expense self-approval, RC-19.5 bypass | lifecycle L171 | `node repro-0333.mjs`, as Accounts. **E1:** INSERT its own expense already `Approved`: allowed. **E2:** INSERT `Approved` with `approved_by` = Owner: allowed, stored as Owner. **E3:** one UPDATE sets `created_by` to another user and `status='Approved'`: allowed. **E4:** `Pending Approval` → `Paid`, skipping Approved: allowed, `approved_by` null. **E5:** set `approved_by` = Owner without a status change: allowed. The baseline self-approve UPDATE is refused, as the negatives claim. | T-10 (`docs/PERMISSIONS.md:723`): an expense submitted by X is never approved by X, on any path. | Guard INSERT as well as UPDATE. Refuse INSERT at `Approved` or `Paid`. Make `created_by`, `approved_by` and `approved_at` server-set (on insert, force `created_by := auth_user_id()`; reject any change to them). Require `old.status='Approved'` before `Paid`. |
| AGB-03 (R) | P1 | Evidence lock, RC-19.4 never engages | lifecycle L172 | `node repro-0332.mjs`. The booking is moved to `Closed` (`closed_at` set). `locked_at` stays **null**. The count of `public` functions that assign it is **0**. Warehouse then soft-removes the booking's evidence reference: **affected=1**. | Closing a booking locks its evidence. The D-EV-4 to D-EV-9 protections then apply to real data. | Add an AFTER UPDATE trigger on `bookings` for the transition to `Closed`. It sets `locked_at = now()` on every `evidence_files` row referenced by that booking or its sessions. Add a lifecycle case that closes a booking and then fails to remove its evidence. |
| AGB-04 (R) | P2 | Evidence branch isolation | lifecycle L173 | `node repro-0332.mjs`, as Warehouse in branch A. Control: `booking_id` = branch-B booking is refused (RLS). Attack: `session_id` = a branch-B session and `booking_id` = an own-branch booking is **allowed**. | A floor role cannot attach evidence to another branch's operation by naming an unrelated booking of its own. | In the policy or a trigger, require each non-null anchor (`session_id`, `return_line_id`, `packing_line_id`, `damage_finding_id`) to resolve to a booking in the caller's branch, and equal `booking_id` when both are set. |
| AGB-05 (R) | P1 | PR #688 (0334): approved content can change | lifecycle L175 | `node repro-0334.mjs`. **PUR-F:** Manager changes `product_id` on an Owner-approved Rs 60,000 request: **allowed**. **PUR-G:** after the Owner moves it to `Ordered`, Warehouse and Coordinator change `product_id`: **allowed**. | O-98 says only the Owner decides a request of Rs 50,000 or more. What the Owner approved (product, supplier, quantity) cannot be changed by others after approval. | In the 0334 trigger: when `OLD.status in ('Approved','Ordered','Received')`, refuse changes to `product_id`, `supplier_id` and `quantity` (and to costs except a decrease) unless the role is Owner, or when the flag is set and the role is not Owner. |
| AGB-06 (R) | P2 | PR #688: approver identity can be forged | lifecycle L174 | **PUR-B:** Manager approves a Rs 40,000 request with `approved_by` = Owner: stored as Owner. **PUR-C:** Manager INSERTs a Rs 49,000 request already `Approved` with `approved_by` = Owner: allowed. | `approved_by` records the actual decider. | On a decision transition, force `NEW.approved_by := auth_user_id()`. Reject a client-supplied `approved_by` otherwise. |
| AGB-07 (R) | P3 | PR #688: un-approve by floor staff | lifecycle L176 | **PUR-E:** Warehouse moves an Owner-approved request back to `Submitted`: allowed. A Manager cannot re-approve it while the flag is set, so a floor role can stall an Owner decision. | Only an approver can reverse a decision. | Treat `Approved`/`Ordered` → `Submitted`/`Draft` as a decision in 0334. |
| AGB-08 (R, latent) | P1 | Online allocation on a cancelled booking | lifecycle L177 | `node repro-payments.mjs`. The booking is cancelled (`cancelled_at` set, stage `Quote`). `allocate_payment_intent` returns `allocated` and writes a **Received Rs 5,000 Advance Payment**. Service role only, and online payments are on hold, so this is latent. | No receipt is booked against a cancelled booking. Route to refund or credit instead. | Add `and v_booking.cancelled_at is null` and `stage <> 'Closed'`. Otherwise mark the intent `paid`, unallocated, for a refund. |
| AGB-09 (R, latent) | P1 | Outstanding accuracy | lifecycle L178 | `node repro-outstanding.mjs`. A Rs 5,000 Received advance with `invoice_id` null is recorded at Quote, then the booking is confirmed. The draft invoice shows **paid 0.00, outstanding 11,300.00**. The next link would then ask for the full 11,300 (`0259`, link amount from invoice outstanding). | Advances paid before the invoice exists reduce its outstanding. | At draft-invoice creation (`create_draft_invoice_on_confirm` and resync), include Received advances for the booking with `invoice_id` null, or have allocation refuse bookings without an invoice. The app's `recordPayment` already requires an invoice. |
| AGB-10 (R) | P2 | Refund/reversal audit and actor | lifecycle L179 | `node repro-payments.mjs`. Manager inserts a Rs 3,000 reversal naming the Owner as `reversed_by` and `approved_by`: allowed, and **0** `audit_events` rows are added. Controls: a reversal over the remaining Rs 2,000 is refused, and Accounts is refused by RLS. | Every money movement is audited with the real actor. | Add `trg_audit_payment_reversals AFTER INSERT ... log_audit_event()`. Force `reversed_by := auth_user_id()`. Set `approved_by` only by the approval path. |
| AGB-11 (R) | P2 | Manual payment actor | lifecycle L180 | Coordinator inserts a payment with `received_by` = Owner: stored as Owner. | The receipt names the real receiver. | Force `received_by := auth_user_id()` for browser sessions (as in 0334's `current_user` pattern). |
| AGB-12 (R) | P2 | Suspended staff become clients | lifecycle L181 | `node repro-0330.mjs`. An active Warehouse account with a client's email gets role Warehouse and client null (correct). The same account deactivated gets **role Client and client = A**, and it reads client A's 2 bookings. | A suspended account resolves to nothing. R-1221.9 says "staff never" resolve to a client. | In `auth_client_id()`, require for branches 2 and 3 that the `users` row is active and its `primary_role = 'Client'`. Consider an inactive-row role other than `Client` in `auth_user_role()` (that needs an owner check, see OD-7). |
| AGB-13 (Read) | P3 | Refund RPC fallback | `0260_online_payment_refunds_and_reconciliation.sql:55`: `users where role in (...)`. `users` has no `role` column (`primary_role`). | The function is not executed on this branch. The query errors whenever `auth.uid()` is null but `app.current_user_id` passes the role check. | — | Use `primary_role`, or refuse when there is no actor. |
| AGB-14 (Read) | P3 | Void invoice when 2FA is armed | lifecycle L182 | Not executed. It only matters once `twoStepAuthRequired` is on. | Voiding needs the same aal2 gate as reading money. | Drop the `or v_caller_role` arm. |
| AGB-15 (Read) | P3 | B-3 doc lag | `docs/PERMISSIONS.md:377` still reads `deposit.release` = "M+ · Accounts", while `rbac.ts` and 0333 are now Owner-only. | — | B-3: the doc moves with the code. | Update the §4.6 row and the T-1 fixture. |
| AGB-16 (Read, latent) | P3 | Provider ref replay across intents | `0259`: the provider_ref reuse check is a plain SELECT, and there is no unique index on `payment_intents (provider, provider_ref)`. | Not executed (concurrency). Same-intent replays are safe (row `FOR UPDATE` plus the `allocated` early return). | Each provider transaction is allocated once, globally. | Partial unique index on `(provider, provider_ref) where provider_ref is not null`. |
| AGB-17 (R, latent) | P3 | Allocation attribution | `0259`: `received_by` = oldest Owner/Admin/Manager, else any user. | The repro payment's `received_by` was a seed user, not an operator. | Online receipts attribute to a system actor. | A dedicated system user, or null with `notes`. |

## Needs owner decision

- **OD-1.** May Manager, Coordinator or Accounts post an `Applied` deposit movement, which also takes the held balance to zero, with only a reason and no linked case or charge? (A full-amount Applied without a reason was refused by `deposit_movements_apply_requires_reason`. With a reason: not executed.)
- **OD-2.** May a Manager approve a purchase request they drafted themselves under Rs 50,000? Reproduced as allowed (PUR-A). No ruling forbids it. T-10 covers expenses only.
- **OD-3.** Does any price rise after approval need re-approval? A Coordinator raised an Ordered request from Rs 40,000 to Rs 49,999 with no new decision (PUR-H4). Crossing Rs 50,000 is refused (PUR-H5).
- **OD-4.** Is an Approved expense's amount frozen? The creator raised an approved Rs 100 expense to Rs 99,999 after another user approved it (E6).
- **OD-5.** Is a refund amount Owner-only under R-1220.5? This is already recorded as an RC-19 decision. `record_online_payment_refund` and `payment_reversals_insert` still admit Admin and Manager (and Accounts for the RPC).
- **OD-6.** `record_crew_payout` takes any TDS rate from 0 to 100 from the caller. Should it come from a Settings value?
- **OD-7.** What role should an inactive `users` row resolve to? Today it resolves to `Client`, which is the root of AGB-12.

## Verified OK

- **Online settlement cannot succeed.** `pay-verify/index.ts:9-15` always returns 503 and records nothing. `pay-init/index.ts:28-36` serves only `providers: []` and `link_details`, and returns 503 for anything else. The frontend returns no providers outside mock (`src/booking/pay/payApi.ts`), so nothing marks a payment successful from the client.
- **Payment hold.** `payment_creation_allowed()` defaults to held and then admits only `service_role`. `create_payment_intent`, `create_booking_payment_link` and `allocate_payment_intent` are not executable by anon or authenticated (`has_function_privilege` query).
- **Link token.** It is two `gen_random_uuid()` joined (about 244 random bits). Only its sha256 is stored, under a unique index. Expiry is 48 hours, and older pending links are expired when a new one is issued. Details return a masked name. Amounts are computed server-side from invoice outstanding or `calculate_advance_required`; no client amount is accepted.
- **Immutability.** `payments` and `payment_reversals` have reject-update and reject-delete triggers. The reversal ceiling locks the payment `FOR UPDATE`. In the repro, a reversal over the remainder was refused and Accounts was refused by RLS.
- **Deposits are liabilities.** The `payments_no_security_deposit` CHECK holds. `invoice_paid_net` and `recompute_invoice_payment_state` count only Received Advance Payment net of reversals. `booking_estimate_total` reads lines, crew and transport only.
- **Duplicates.** `client_uuid` is unique on `payments`, `payment_reversals` and `payment_intents`.
- **VAT.** `invoice_vat_amount = round(taxable * vat_rate, 0)` (whole rupee, half away from zero) matches `money.ts:133-151` `toWholeRupee` half-up for positive amounts.
- **Law 6 reads.** `payments`, `security_deposits`, `expenses` and `payment_intents` (staff) are read via `auth_can_view_money()`, which fails closed for Warehouse, Technician, Driver, Client and anon.
- **0333.** A non-Owner `Released` movement is refused, and the baseline self-approval UPDATE is refused.
- **0332.** A floor role naming a branch-B `booking_id` directly is refused. The storage evidence bucket is gated by the booking/session path (`auth_storage_object_allowed`) plus restrictive no-update and no-delete policies.
- **0331.** The `online_profiles`, `client_collectors` and `client_id_documents` revokes hold (post-conditions, and the negatives at 121/121).
- **0334 threshold controls.** Manager approving Rs 60,000 is refused; Rs 40,000 is allowed. The O-98 flag is set server-side. A Coordinator raising an Ordered request to Rs 98,998 is refused.
- **Credentials.** A committed-credential pattern scan (JWT, `sk_live`, inline service key) found no matches.

## Not verified

- **Provider HMAC/signature, constant-time compare, signed fields.** No provider verification code exists (online payments are on hold), so there is nothing to verify. This must be reviewed before un-holding.
- **Supabase behaviour.** JWT claims, PostgREST and real storage grants: PGlite only. RLS proven here is not proven for production.
- **Concurrency.** Two simultaneous callbacks or reversals were not executed.
- **PR #688's own gates.** I did not run `check:pglite` or lifecycle on that branch; I applied 0334 on top of `d6abf5d4` only. The `approvals.ts` UI change was not reviewed in depth.
- **Not covered at all:** browser or staging acceptance, `client_collectors_v`, and the 11 allow-listed definer RPCs.
