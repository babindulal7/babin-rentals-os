# Migration ledger — claim a number before writing SQL

Three lanes write migrations in parallel. To stop two branches using the same number:

1. In your branch's **first commit**, add a row below with the next free number, your task id,
   a slug and your branch, status `claimed`.
2. Name the file `supabase/migrations/<number>_<slug>.sql`.
3. Update the status as it moves: `claimed → written → verified (check:pglite + check:lifecycle
   green in one run) → staging → live (batch N)`.
4. If a merge conflict on this file shows a collision, **the later merge renumbers** its file and
   its row (as 0175 → 0177 did on 25 Oct) and fixes every comment that cites the number.
5. Never reuse a number that exists in the repo **or** in the live ledger
   (`docs/live/schema_migrations_*.txt`). `0175` is unused on purpose — do not take it.

**Next free number: 0330**  (0329 backend security hardening, renumbered from 0325 on 21 Dec 2026; 0328 O-71 (SEC-1) and O-72 (SEC-2) floor purchase cost and client ID write guards, 20 Dec 2026, written, not applied)  (0327 bug sweep 2026-12-18, written as 0320 and re-added after #670/#681; 0326 OS-03 Coordinator delivery bookings (#672); 0325 SEC-0322 collateral row scope (#674); 0324 OS-02 close-out: credit notes, client ID and PAN; 0323 OS-02 batch 2: invoice numbering; renumbered 20 Dec in the #668/#669/#674 consolidation; 0322 Law 6 clients credit guard, 19 Dec 2026, applied to staging; 0321 OS-02 security audit batch 1; 0320 bug sweep 2026-12-18; 0304 skipped: #659's email hardening moved to 0319; 0305-0318 bug-review 2026-12-15, renumbered from 0296-0309 on 18 Dec when merged onto main)  (0245-0251 R-9.18; 0252 T2-23; 0253 T2-24; 0254 T3-14; 0255 T7-02; 0256 T7-04; 0257 T7-03; 0258 T7-05; 0259 T7-15; 0260 T7-07; 0261 T9-02; 0262 T7-14; 0263 T7-13; 0264 T7-13; 0265 T7-04; 0266 R-22.8; 0267 T1-17; 0268 T1-18; 0269 T1-17; 0270 email-rpc-least-privilege; 0271 payment-allocation-service-only; 0272 partner-stock-read-contract; 0273 reconcile-sign-in-events-immutability; 0274–0292 see the table; 0293–0294 CFG; 0295 held by #635 definer views staff scope; 0296–0297 CFG; 0298–0300 reserved for phase3-security; 0301 #642; 0302 #646; 0303 #656)

> **Applied-state check, 18 Dec 2026.** `schema_migrations` was read (select only) on staging (`klhmsrunqrdxjudyhnkm`) and live (`sxguwvgoserhdolewibb`). Rows below that said "written" or "not applied" for numbers recorded on both projects were corrected, and the old text is kept after "Previously". Numbers 0059, 0060, 0069, 0073, 0081 and 0082 are recorded on staging but not on live under those numbers (effect on live not verified). 0291 is on staging only. 0260, 0261 and 0271 are on live but not on staging under those numbers. Detail: `docs/live/APPLY_PLAN_BATCH_2_2026-12-18.md`.
>
> **Legacy exception:** `0188` exists as two distinct, locally verified migration files
> (`0188_smart_reservation_holds.sql` and `0188_staff_renting_gear.sql`). Both are preserved because
> later verified migrations depend on their applied order; do not rename, edit or reuse either one.
>
> **RULING 2026-12-20 (O-60, O-59).** 0291 is skipped on live (option b): live keeps its identical trigger functions, and no row is added under 0291. 0302 is held out of Batch 2 until tokens can be created (option b). Detail: `RULINGS-2026-12-20.md`.

| Number | Task | Slug | Branch | Status |
|---|---|---|---|---|
| 0333 | RC-19.5 financial authority, 22 Dec 2026: deposit release is Owner-only (R-1220.5; `deposit_movements` refuses a `Released` row from any other role); expense self-approval refused and approver recorded (`approved_by`, `approved_at`) | rc19-financial-authority | rc19/security-remediation-20261222 | written; PGlite negatives in scripts/rc19-security-negatives.mjs; revert `supabase/rollbacks/0333_revert.sql`; not applied (N-5) |
| 0332 | RC-19.4 evidence isolation, 22 Dec 2026: Warehouse and Technician link evidence only to a booking in their own branch; locked evidence (booking Closed) cannot gain, lose or change references, and locked files cannot change or be removed (TRIGGER REQUIRED in 0003, now implemented) | rc19-evidence-isolation | rc19/security-remediation-20261222 | written; PGlite negatives in scripts/rc19-security-negatives.mjs; revert `supabase/rollbacks/0332_revert.sql`; not applied (N-5) |
| 0331 | RC-19.2 and RC-19.3, 22 Dec 2026: client portal write restrictions (online_profiles writes only through online_profile_save; client_collectors writes follow canManageClientCollectors; no DELETE or TRUNCATE on identity tables) and Coordinator base-table read of online_profiles removed | rc19-client-write-and-identity-privacy | rc19/security-remediation-20261222 | written; PGlite negatives in scripts/rc19-security-negatives.mjs; post-conditions in the file; revert `supabase/rollbacks/0331_revert.sql`; not applied (N-5) |
| 0330 | RC-16 client identity role and portal-status gate (R-1221.9, 21 Dec 2026), imported unchanged from e226b2471 (blob 1f34fc34) | client-identity-suspended-and-role-gate | claude/release-step3-20261221 (e226b2471), carried into rc19/security-remediation-20261222 | written; revert `supabase/rollbacks/0330_revert.sql`; not applied (N-5) |
| 0329 | Backend security patch, 20 Dec 2026 (plan fix 1; renumbered from 0325 on 21 Dec 2026). Collateral (plan fix 2) is in 0325 (`collateral_documents_row_scope`). | backend-security-hardening | integrate/release-rc-20261221 (from claude/backend-security-patch-20261220) | written; TRUNCATE revoked from anon and authenticated; direct DML revoked on payment_intents and calendar_feed_tokens (credit_notes kept, O-80). Post-conditions in the file. Not applied (N-5). |
| 0328 | O-71 (SEC-1) and O-72 (SEC-2), 20 Dec 2026: floor purchase-request cost and client ID write guards | 0328_law6_floor_cost_and_id_write_guards | claude/completion-plan-phase1-on-main | written; not applied (N-5) |
| 0319 | Email (#659, renumbered from 0304 on 18 Dec 2026 to follow 0305-0318) | client-message-events-hardening | claude/project-thread-epc6wq (on claude/bug-review-fixes-2026-12-18) | written; check:pglite + check:lifecycle green in one run; not applied (N-5); supersedes 0218/0219 mock_sent, adds On Rent reschedule, Law 6 & branch isolation |
| 0327 | Bug sweep 2026-12-18 (written as 0320 on 18 Dec; dropped by the #666 revert #670, not carried by #681): counter sales skip staff booking rules, request_jwt_role(), payment checks use cancelled_at, public QR shows only public items, qr_tokens read-only to authenticated | sweep-2026-12-18-fixes | fix/sweep-fixes-0327 | written; check:pglite + check:lifecycle green (L152-L154); not applied (N-5) |
| 0326 | OS-03 money and availability, batch 1 (19 Dec 2026; written as 0324 on #672): Coordinator delivery bookings | os03-coordinator-delivery-booking | claude/os03-money-rules-1797702941 (PR #672), consolidated into PR #669 | written; check:pglite + check:lifecycle green in one run (L150); not applied (N-5); apply after 0325 |
| 0325 | SEC-0322 collateral row scope (#674; written as 0322, renumbered 20 Dec) (PERMISSIONS §10, D1, T2-03) | collateral-documents-row-scope | security/0322-collateral-row-scope, consolidated into PR #669 | written; check:pglite + check:lifecycle to be run in one run (see PROGRESS 2026-12-19) |
| 0324 | OS-02 close-out (19 Dec 2026; written as 0323): credit note numbers, client ID number and PAN | os02-credit-note-numbers-and-client-identity-columns | claude/os02-batch2-179768802922035 (PR #669) | written; not applied (N-5); apply after 0323 |
| 0323 | OS-02 batch 2 (19 Dec 2026; written as 0322): invoice number, status and paid amount server-owned. Its O-71/O-72 sections were dropped: 0321 carries them (#668) | os02-invoice-numbering-server-owned | claude/os02-batch2-179768802922035 (PR #669) | written; not applied (N-5); apply after 0322 |
| 0322 | OS-02 follow-up: the clients part of batch 3 (19 Dec 2026; owner: "Clients guard alone, now"; O-73, Owner/Admin/Manager only for store credit) | law6-clients-credit-guard | os01/law6-reverts-20261219 (PR #668) | written 19 Dec 2026; revert `supabase/rollbacks/0322_revert.sql`; live pending Babin's backup confirmation (N-5) |
| 0321 | OS-02 Law 6 money-write guard and ID verification (#668 content, 20 Dec 2026; #666's 0321 was reverted by #670) | law6-money-write-guard-and-id-verification | os01/law6-reverts-20261219 (PR #668) | written; not applied (N-5); apply after 0320 is absent: 0320 is reverted, so this applies after 0319 |
| 0318 | bug-review 2026-12-15 #9 follow-up (was 0309 on fix/bug-review-2026-12-15) | confirm-booking-capacity-uses-effective-window | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L141); not applied (N-5) |
| 0317 | bug-review 2026-12-15 #9 follow-up (was 0308 on fix/bug-review-2026-12-15) | confirm-booking-releases-surplus-units | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L140); not applied (N-5) |
| 0316 | bug-review 2026-12-15 #6 (was 0307 on fix/bug-review-2026-12-15) | membership-discount-follows-current-gear | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L132); not applied (N-5) |
| 0315 | bug-review 2026-12-15 #5 (was 0306 on fix/bug-review-2026-12-15) | create-booking-included-parts-unpriced | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L131); not applied (N-5) |
| 0314 | bug-review 2026-12-15 #37 (was 0305 on fix/bug-review-2026-12-15) | bind-online-account-requires-confirmed-email | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L108); not applied (N-5) |
| 0313 | bug-review 2026-12-15 #17 (was 0304 on fix/bug-review-2026-12-15) | booking-vat-rate-readable | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L130); not applied (N-5) |
| 0312 | bug-review 2026-12-15 #25 (was 0303 on fix/bug-review-2026-12-15) | external-hold-conflict-ignores-released-reservations | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L123); not applied (N-5) |
| 0311 | bug-review 2026-12-15 #11 (was 0302 on fix/bug-review-2026-12-15) | external-hold-sync-idempotent | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L122); not applied (N-5) |
| 0310 | bug-review 2026-12-15 #10 (was 0301 on fix/bug-review-2026-12-15) | capacity-trigger-restores-partner-stock | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L121); not applied (N-5) |
| 0309 | bug-review 2026-12-15 #9 (was 0300 on fix/bug-review-2026-12-15) | capacity-counts-holds-spanning-window-start | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L120); not applied (N-5) |
| 0308 | bug-review 2026-12-15 #33 (was 0299 on fix/bug-review-2026-12-15) | staff-helper-functions-staff-only | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L107); not applied (N-5) |
| 0307 | bug-review 2026-12-15 #32 (was 0298 on fix/bug-review-2026-12-15) | booking-request-portal-binding-only | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L106); not applied (N-5) |
| 0306 | bug-review 2026-12-15 #31 (was 0297 on fix/bug-review-2026-12-15) | booking-request-catalogue-items-only | claude/bug-review-fixes-2026-12-18 | written; check:pglite + check:lifecycle green in one run (Step L110); not applied (N-5) |
| 0305 | bug-review 2026-12-15 #1 (was 0296 on fix/bug-review-2026-12-15) | client-message-processor-service-only | claude/bug-review-fixes-2026-12-18 | 19 Dec 2026: applied to staging (klhmsrunqrdxjudyhnkm), recorded in schema_migrations; grant verified (authenticated and anon no longer execute, service_role does); applied to live (sxguwvgoserhdolewibb) on 19 Dec 2026 after Babin confirmed the backup; grant verified on live (authenticated and anon false, service_role true, recorded). Earlier note: written; check:pglite + check:lifecycle green in one run (Step L109); not applied (N-5) |
| 0303 | T12-07 (R-1216.1) | damage-finding-decline | lane-b/T12-07-approvals-record | verified (check:pglite 296/296 + check:lifecycle 105/105 Step L105), not applied (N-5). Apply before its app code is deployed: the inbox reads the new columns. 0296-0297 are held by #636/#655, 0298-0300 reserved on integration/rental-os-security-phase3-20261216, 0301-0302 proposed there for #642 and #646 |
| 0302 | Dual-purpose QR (#646) | dual-purpose-qr-tokens | feat/dual-purpose-qr-resolver | written, not applied (N-5); renumbered 0298→0302 on 16 Dec (0298-0300 reserved for the security set, 0301 #642) |
| 0301 | Partial pickup quantity guards (#575 GLM-03, recovered from archived #503; renumbered 0296→0298→0301: #636 owns 0296-0297, the security set reserves 0298-0300) | partial-pickup-quantity-guards | feat/glm-checkpoint-recovery-20261214 | written+renumbered 14 Dec; verified (check:pglite 296/296 + check:lifecycle 104/104 on the branch); not applied (N-5) |
| 0300 | SEC-F03 (#447) | identity-doc-privacy-hardening | integration/r02-trial-candidate-20261216 | repaired & promoted from phase3-security (atomic token redemption, role+branch scoped RPCs, token_hash hidden); not applied (N-5) |
| 0299 | SEC-F02 (#440) | cancellation-security-superseded | main (`20261125150654`) | **superseded by `20261125150654_cancellation_branch_boundary.sql`** on `main` (34/34 `check:security` passing); reserved number skipped to prevent state-probing regression |
| 0298 | SEC-F01 (#430) | payment-security-rpc-hardening | integration/r02-trial-candidate-20261216 | repaired & promoted from phase3-security (`(value #>> '{}')::boolean`, JWT caller role detection, `paymentHoldEnabled` registered, 0271 revoke preserved); not applied (N-5) |
| 0297 | CFG-03 revisions and reasons | settings-revisions-and-reasons | claude/cfg-02-limits-revisions-screens | verified (check:pglite 298/298 + check:lifecycle 105/105, 13 Dec), not applied (N-5); renumbered from 0287 when carried onto main (16 Dec). 19 Dec (R-1219.4, narrowed by R-1219.5): an Owner-only check for `rentalIntelligenceEnabled` was added, and R-1219.5 removes it, because the pilot switch now takes the B26 Owner and Admin check. The batch 2 bundle section is synced. The 13 Dec verification does not cover that edit; check:pglite and check:lifecycle were green in one local run on this branch on 19 Dec (see the 19 Dec PROGRESS entry), and a dispatched CI run on `claude/revert-666-gate` is still needed. |
| 0296 | CFG-04 booking limits | booking-rules | claude/cfg-02-limits-revisions-screens | verified (check:pglite 298/298 + check:lifecycle 105/105 Step L104, 13 Dec), not applied (N-5); renumbered from 0286 and lifecycle L102 → L104 when carried onto main |
| 0295 | Definer views review follow-up (A-1..A-5) | definer-views-staff-scope | fix/definer-views-staff-scope-0295 | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written; tested on staging 13 Dec in rolled-back transactions; not applied (needs Babin's yes; N-5) |
| 0294 | CFG-01 N-1/N-2 | read-booking-for-change-money-and-vat | claude/cfg-01-audit-fixes | verified (check:pglite 296/296 + check:lifecycle 104/104, 13 Dec), not applied (N-5); renumbered from 0285 when carried onto main 13 Dec (main had taken 0284-0292) |
| 0293 | CFG-01 F-1 | settings-server-contract | claude/cfg-01-audit-fixes | verified (check:pglite 296/296 + check:lifecycle 104/104, 13 Dec), not applied (N-5). 19 Dec (R-1219.4): the `rentalIntelligenceEnabled` allowlist entry and its On/Off check are back; the file is byte-identical to `main`'s copy (blob 1047c204f). Checked on this branch on 19 Dec in one local run with 0297 (see the 19 Dec PROGRESS entry). CI must still be dispatched on `claude/revert-666-gate` (CLAUDE.md: a branch gets CI only by manual dispatch). Claimed above the Dec 11 release ledger (0274–0283); renumbered from 0284 when carried onto main 13 Dec (main had taken 0284-0292) |
| 0292 | Definer views review (Supabase advisor, 48 views) | definer-views-read-only-and-row-scoped | fix/definer-views-0292 (#629, merged 13 Dec) | applied to staging and live 13 Dec on Babin's yes; role-tested on both (live in a rolled-back transaction) |
| 0291 | Plan Stage 0 step 0.4 | live-only-external-hold-conflict-checks | fix/stage0-live-only-external-hold-checks | applied to staging 13 Dec (schema_migrations, read 18 Dec 2026). No schema_migrations row on live under 0291, but both trigger functions and both triggers it defines exist on live with the same logic (hash-checked 18 Dec 2026); live has them from a hand-made change. Previously: written; brings two live-only trigger functions and their triggers into the repo, bodies as exported from live 12 Dec; no change on live; not applied (N-5) |
| 0290 | Stage 2 step 2.2 (R-1212.10/11 c) | branch-contact-details-read-scope | fix/stage2-settings-db-locks | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); renumbered after #607 moved to 0280-0285 (0288 and 0289 are taken by #612 and #618) |
| 0289 | Stage 2 step 2.2 (R-1213.1, R-1213.2) | client-block-and-deactivation-reasons | docs/stage2-rulings-2026-12-13 | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: verified (check:pglite 291/291 + check:lifecycle 104/104 Step L103); not applied (N-5) |
| 0288 | Stage 2 step 2.3 (RD-02) | booking-rental-day-start-immutable | fix/stage2-rd02-rental-day-start | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: applied to staging 2026-12-12 on Babin's yes (klhmsrunqrdxjudyhnkm, version 20261212150029). Staging test, rolled back: moving rental_day_start refused; an Owner edit saved with the audit row. Not applied to live. |
| 0287 | Stage 2 step 2.2 (R-1212.11 a) | settings-business-details-read-scope | fix/stage2-settings-db-locks | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); renumbered after #607 moved to 0280-0285 (0288 and 0289 are taken by #612 and #618) |
| 0286 | Stage 2 step 2.2 (R-1212.11 b) | numbering-registry-least-privilege | fix/stage2-settings-db-locks | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); renumbered after #607 moved to 0280-0285 (0288 and 0289 are taken by #612 and #618) |
| 0285 | Stage 1 step 1.5 | morning-digest-service-only | fix/stage1-notification-email-security | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); from release stack #563-#602; renumbered from 0279-0284 after main took 0279 |
| 0284 | Stage 1 step 1.5 | payment-reminder-whatsapp-queue-isolation | fix/stage1-notification-email-security | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); from release stack #563-#602; renumbered from 0279-0284 after main took 0279 |
| 0283 | Stage 1 step 1.5 | email-active-recipient | fix/stage1-notification-email-security | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); from release stack #563-#602; renumbered from 0279-0284 after main took 0279 |
| 0282 | Stage 1 step 1.5 | transactional-email-audit-scope | fix/stage1-notification-email-security | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); from release stack #563-#602; renumbered from 0279-0284 after main took 0279 |
| 0281 | Stage 1 step 1.5 | transactional-email-requester-scope | fix/stage1-notification-email-security | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); from release stack #563-#602; renumbered from 0279-0284 after main took 0279 |
| 0280 | Stage 1 step 1.5 | notification-security-consolidated | fix/stage1-notification-email-security | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); from release stack #563-#602; renumbered from 0279-0284 after main took 0279 |
| 0279 | O-34 | drop-validate-mfa-provider-proof | fix/o34-drop-validate-mfa-provider-proof | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5). 0278 is claimed by fix/stage0-revoke-anon-trigger-execute. |
| 0278 | Stage 0 step 0.7 | revoke-anon-execute-on-trigger-functions | fix/stage0-revoke-anon-trigger-execute | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5) |
| 0277 | backend-audit-2026-12-10 | capture-production-only-functions | record/live-0274-0277-from-production | applied to production 2026-12-10 minus the 5-arg record_online_payment_refund. Applied text: docs/live/0277_production_apply.sql. The hardened repository file is the forward source of truth (R-12.1); the production text is historical evidence only. Repository differences preserve the get_unreconciled_online_payments AAL2 gate, delegate log_sign_in_event to record_sign_in_event, and exclude the unsupported 5-arg refund overload. validate_mfa_provider_proof excluded (O-34). Repository version applied to production 2026-12-12 on Babin's "Do both" (as 0277_capture_production_only_functions_repo_version). |
| 0276 | backend-audit-2026-12-10 | rls-initplan-wrap-auth-calls | record/live-0274-0277-from-production | applied to production 2026-12-10. Production variant of external_holds_staff_write differs from the repo. See docs/verification/PRODUCTION_APPLY_RUNBOOK_2026-12-10.md. |
| 0275 | backend-audit-2026-12-10 | null-safe-staff-role-guards | record/live-0274-0277-from-production | applied to production 2026-12-10. Rollback: docs/live/ROLLBACK_PRODUCTION_2026-12-10.sql. |
| 0274 | backend-audit-2026-12-10 | close-external-hold-sync-bypass-and-drift-grants | record/live-0274-0277-from-production | applied to production 2026-12-10. Rollback: docs/live/ROLLBACK_PRODUCTION_2026-12-10.sql. Repo morning-digest 0274 is a separate lane, renumber pending. |
| 0273 | T1-18 / staging-reconcile | reconcile-sign-in-events-immutability | refactor/todo-cleanups-1-to-7 | verified (check:pglite 275/275 + check:lifecycle 102/102) |
| 0272 | T2-24 | partner-stock-read-contract | main | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5) |
| 0271 | T7-05 / launch-safety | payment-allocation-service-only | main | applied to live 10 Dec (schema_migrations, read 18 Dec 2026). Staging holds the same payment-allocation change only as an unnumbered row (20261203172933), not as 0271. Previously: written, not applied (N-5) |
| 0270 | T5 / security | email-rpc-least-privilege-and-disable-mock-payment-sends | fix/email-rpc-least-privilege-mock-stop-20261126 | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5) |
| 0269 | T1-17 | mfa-provider-proof-and-session-safety | fix/t1-17-postmerge-provider-proof-audit-integrity-20261123 | APPLIED live by Babin 24 Nov 2026 (sxguwvgoserhdolewibb; 277 total migrations verified, 0 drift with staging) |
| 0268 | T1-18 | sign-in-events-and-new-device | lane-a/T1-18-sign-in-events-and-new-device | APPLIED live by Babin 24 Nov 2026 (sxguwvgoserhdolewibb; 277 total migrations verified, 0 drift with staging) |
| 0267 | T1-17 | database-enforced-aal2-money-roles | main | APPLIED live by Babin 24 Nov 2026 (sxguwvgoserhdolewibb; 277 total migrations verified, 0 drift with staging) |
| 0266 | R-22.8 | manager-approvals-to-owner | feat/launch-migrations-2026-11-22 | APPLIED live by Babin 24 Nov 2026 (sxguwvgoserhdolewibb; 277 total migrations verified, 0 drift with staging) |
| 0265 | T7-04 | submit-request-rates-in-paisa | feat/launch-migrations-2026-11-22 | APPLIED live by Babin 24 Nov 2026 (sxguwvgoserhdolewibb; 277 total migrations verified, 0 drift with staging) |
| 0264 | T7-13 | public-product-family-options | feat/launch-migrations-2026-11-22 | APPLIED live by Babin 24 Nov 2026 (sxguwvgoserhdolewibb; 277 total migrations verified, 0 drift with staging) |
| 0263 | T7-13 | product-families | feat/launch-migrations-2026-11-22 | APPLIED live by Babin 24 Nov 2026 (sxguwvgoserhdolewibb; 277 total migrations verified, 0 drift with staging) |
| 0262 | T7-14 | online-booking-away-mode | feat/t7-14-away-switch-20261122 | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: APPLIED live by Babin 24 Nov 2026 (sxguwvgoserhdolewibb; 277 total migrations verified, 0 drift with staging) |
| 0261 | T9-02 | external-holds-and-double-booking-prevention | lane-a/T9-02-cutover-holds-prevention | applied to live 22 Nov (schema_migrations, read 18 Dec 2026). No row on staging: staging is behind live on this number. Previously: APPLIED live by Babin 24 Nov 2026 (sxguwvgoserhdolewibb; 277 total migrations verified, 0 drift with staging) |
| 0260 | T7-07 | online-payment-refunds-and-reconciliation | lane-c/T7-07-refunds-and-reconciliation | applied to live 22 Nov (schema_migrations, read 18 Dec 2026). No row on staging: staging is behind live on this number. Previously: APPLIED live by Babin 24 Nov 2026 (sxguwvgoserhdolewibb; 277 total migrations verified, 0 drift with staging) |
| 0259 | T7-15 | payment-link-from-any-booking | lane-c/T7-03-online-booking-requests-and-client-portal | verified |
| 0258 | T7-05 | payment-intents-and-fonepay | lane-c/T7-03-online-booking-requests-and-client-portal | verified |
| 0257 | T7-03 | client-accounts-and-portal-binding | lane-c/T7-03-online-booking-requests-and-client-portal | verified |
| 0256 | T7-04 | booking-requests-and-staff-queue | lane-c/T7-03-online-booking-requests-and-client-portal | verified |
| 0255 | T7-02 | booking-site-and-public-catalogue | lane-c/T7-02-booking-site-and-public-catalogue | verified |
| 0254 | T3-14 | draft-invoice-resync-integrity-and-settlement-numbering | lane-c/T3-14-draft-invoice-full-settlement | verified |
| 0253 | T2-24 | temporary-stock-from-partners | lane-a/T2-24-partner-stock-0253 | verified |
| 0252 | T2-23 | allow-overbooking-on-chosen-products | feat/t2-23-product-overbooking-0245 | verified |
| 0238 | T3-30 | consumables-pricing-restock-and-low-stock | lane-c/T3-30-consumables-unit-price-add-at-the | verified |
| 0237 | T3-28 | rental-day-start-setting | lane-c/T3-28-rental-day-start-as-a-setting | verified |
| 0225 | T0-12 / T6 glossary | owner-approved-glossary-revisions | lane-a/T0-12-main-integration | APPLIED live 7 Nov 2026 as 20261107105159 after validated backup; 17 local gates and live DB/RLS/RPC post-checks PASS; hosted/device acceptance pending |
| 0224 | T5-12 | offer-campaigns-and-recipients | lane-b/T5-12-offer-emails-to-clients | verified |
| 0178 | T2-reset | quantity-only-reset | lane-a/T2-quantity-reset | verified |
| 0179 | T2-04 | gate1-override-by-handover-staff | lane-a/T2-04-gate1-override | verified |
| 0180 | T2-05 | technician-floor-verbs | lane-a/T2-05-technician-floor | verified |
| 0181 | T2-03 | collateral-deposit-id-card | lane-a/T2-03-collateral-deposit | verified |
| 0182 | T2-12 | client-collectors-and-id-on-file | lane-a/T2-12-client-collectors-and-id-on-file | verified |
| 0183 | T2-13 | reset-self-qc-when-alone | lane-a/T2-13-self-qc-when-alone | verified |
| 0184 | T2-06 | repair-job-closes-damage | lane-a/T2-06-repair-job-closes-the-damage | verified |
| 0185 | T4-04 | team-notes | lane-b/T4-04-team-notes-repair | verified |
| 0186 | T4-05 | shift-handovers | lane-b/T4-05-shift-handover-on-the-database | verified |
| 0187 | T4-01 | delivery-dispatch-rpcs | lane-b/T4-01-delivery-dispatch-on-the-database | verified |
| 0188 | T3-smart-reservations | smart-reservation-holds | lane-c/T3-smart-reservations | verified |
| 0188 | T8-09 | staff-renting-gear | main (`d6d2fae7`) | verified; legacy duplicate number |
| 0189 | T4-07 | delivery-zones | lane-b/T4-07-delivery-zones | verified |
| 0190 | T4-08 | one-time-rider-link | lane-b/T4-08-one-time-rider-link | verified |
| 0191 | T4-02 | delivery-reschedule-rpc | lane-b/T4-02-reschedule-a-delivery | verified |
| 0192 | T5-01 | notification-records | lane-b/T5-01-notification-records | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: claimed |
| 0193 | T3-14a | invoice-write-hardening | lane-c/T3-14a-invoice-write-hardening | verified |
| 0194 | T2-15 | reset-damage-opens-case | lane-a/T2-15-damage-found-during-reset | verified |
| 0195 | T8-01 | load-membership-plans | lane-a/T8-01-load-babin-s-plans | verified |
| 0196 | T8-02 | membership-plans-admin | lane-a/T8-02-plans-admin-screen | verified |
| 0197 | T8-03 | membership-plan-change-credit | lane-a/T8-03-change-plan-with-credit-for-unused | verified |
| 0198 | T8-04 | renew-client-membership | lane-a/T8-04-renew-a-lapsed-membership | verified |
| 0199 | T8-08 | tds-on-crew-payouts | lane-a/T8-08-tds-on-crew-payouts | verified |
| 0200 | T3-14b | draft-at-confirm | lane-c/T3-14b-draft-at-confirm | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: claimed |
| 0201 | T8-09 | collateral-masking-chars | (main, 1 Nov) | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written |
| 0202 | T8-09 | staff-discount-is-money-setting | claude/file-update-d4b7b1 | verified |
| 0203 | SEC-05/W68 | restore-driver-client-view-scopes | fix/2026-11-01-driver-client-view-scope-0203 | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written; staging required |
| 0204 | T4-08 | rider-link-v2-contract-fix | fix/2026-11-02-rider-link-contract-0204 | verified |
| 0205 | T3-14b | extend-booking-without-draft | claude/ecc-repo-setup-728bf3 | verified |
| 0206 | T4-09 | delivery-route-map-pins | lane-b/T4-09-delivery-route-map-pins | verified |
| 0207 | T8-06 | crew-overtime-half-full-day | lane-a/T8-06-crew-overtime-half-or-full-day | verified |
| 0208 | T1-15 | staff-pin-four-digits | lane-a/T1-15-switch-user-with-name-plus-pin | verified |
| 0209 | T4-10 | calendar-feed-tokens | lane-b/T4-10-jobs-in-phone-calendars | verified |
| 0210 | T4-11 | problem-reports | lane-b/T4-11-report-a-problem | verified |
| 0211 | T4-03 | delivery-proof | lane-b/T4-03-delivery-proof | verified |
| 0212 | T3-03 | cancellation-fee-tiers | lane-c/T3-03-cancellation-fee-tiers | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written |
| 0213 | T3-04 | non-vat-bills | lane-c/T3-04-non-vat-bills | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written |
| 0214 | T3-07 | opening-balances | lane-c/T3-07-opening-balances | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written |
| 0215 | T5-03 | email-sending-and-log | lane-b/T5-03-email-sending-service | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written |
| 0216 | T5-04 | morning-digest-schedule-and-query | lane-b/T5-04-morning-digest | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written |
| 0217 | T5-05 | notification-preferences | lane-b/T5-05-notification-preferences | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written |
| 0218 | T5-07 | client-message-events | lane-b/T5-07-automatic-client-emails | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written |
| 0219 | T5-08 | payment-reminders | lane-b/T5-08-payment-reminders | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written |
| 0220 | T5-09 | push-subscriptions | lane-b/T5-09-phone-pop-ups | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written |
| 0221 | T2-17 | guard-unit-identity-edits | lane-a/T2-17-unit-editor-permissions-preflight | verified (check:pglite 221/221) |
| 0222 | T3-smart-reservations | repair-confirm-booking-atomic-and-reservation-dedup | audit/system-design-consistency-20261105 | verified |
| 0223 | T3-12 | product-aliases | lane-c/T3-12-paste-a-whatsapp-gear-list | verified (check:pglite 220/220 + check:lifecycle 63/63) |
| 0224 | T5-12 | offer-campaigns-and-recipients | lane-b/T5-12-offer-emails-to-clients | verified |
| 0226 | T4-12 | bulk-update-products | lane-b/T4-12-bulk-edit-products | verified |
| 0227 | T5-13 | message-templates | lane-b/T5-13-edit-email-and-document-texts | verified |
| 0228 | R-9.2 | membership change keeps join date (`keep_join_date`) | lane-b/ux-polish-forgiveness-and-sync | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5) |
| 0229 | T3-25 | booking-tags | lane-c/T3-25-tags-on-bookings | verified (check:pglite 226/226 + check:lifecycle 68/68 Step L68) |
| 0230 | T3-26 | project-name-and-shoot-location | lane-c/T3-26-project-name-and-shoot-location-on | verified |
| 0231 | T3-27 | pro-forma-document-type | lane-c/T3-27-pro-forma-invoice-from-the-draft | verified (check:pglite 228/228 + check:lifecycle 71/71 Step L71) |
| 0232 | T4-security | secure-temporary-hold-rpcs | repair/pr-55-hold-auth | verified (PR #133 merged) |
| 0233 | T3-security | extend-booking-and-resync-auth | repair/pr-53-invoice-extension-auth | verified (PR #135 merged) |
| 0234 | T2-18 | return-damage-photo-per-unit | lane-a/T2-18-finish-evidence-capture-what-t2-16 | verified (PR #80 merged) |
| 0235 | T4-09-security | delivery-route-branch-hardening | fix/t4-09-route-branch-hardening-0209 | verified |
| 0236 | T3-07 | opening-balances-append-only | lane-c/T3-07-opening-balances | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written |
| 0237 | T2-21 | planned-equipment-downtime | lane-a/T2-21-planned-downtime-with-a-reason | verified (check:pglite 236/236 + check:lifecycle 78/78 Step L73) |
| 0238 | T3-28 | rental-day-start-setting | lane-c/T3-28-rental-day-start-as-a-setting | verified (check:pglite 235/235 + check:lifecycle 77/77) |
| 0239 | T3-30 | consumables-pricing-restock-and-low-stock | lane-c/T3-30-consumables-unit-price-add-at-the | verified (check:pglite 236/236 + check:lifecycle 76/76 Step L73) |
| 0240 | T2-22 | time-between-rentals-account-wide-or-per-product | lane-a/T2-22-time-between-rentals-account-wide-or | verified (check:pglite 236/236 + check:lifecycle 76/76 Step L74-L75) |
| 0241 | T3-29 | extension-clash-manager-decides-and-at-risk | lane-c/T3-29-extension-clash-the-manager-decides | verified (PR #208) |
| 0242 | T2-19 | return-damage-signature-and-refusal | lane-a/T2-19-signature-at-return-when-damage-is-found | verified (check:pglite 239/239 + check:lifecycle 80/80 Step L78-L79) |
| 0243 | T3-18 | change-confirmed-booking | lane-c/T3-18-change-confirmed-booking | verified (check:pglite 241/241 + check:lifecycle 85/85 Step L82-L84) |
| 0244 | T3-31 | counter-sale-atomic | feat/t3-31-counter-sale-atomic | verified (check:pglite 242/242 + check:lifecycle 86/86 Step L85; PR #234 & #240 merged) |
| 0245 | R-9.18 / R-9.20 | delivery-zone-vehicle-fee-grid | feat/r-9-18-delivery-fee-grid | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5) |
| 0246 | O-28 / O-30 | dispatch-zone-fee-from-grid | feat/r-9-18-delivery-fee-grid | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); needs 0245 first |
| 0247 | O-28 | retire-per-zone-fee-on-create | feat/r-9-18-delivery-fee-grid | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); column kept, fee optional on create; needs 0245 and 0246 |
| 0248 | O-28b | delivery-zone-distance-band | feat/r-9-18-delivery-fee-grid | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); own table, read by staff roles, written by Owner/Admin/Manager; check only, no price depends on it; needs 0189 |
| 0249 | O-28b S2 | late-night-delivery-is-money-setting | feat/r-9-18-delivery-fee-grid | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); adds lateNightDeliveryRupees to settings_is_money_key() (same shape as 0202); needs 0158 |
| 0250 | O-28b S2 | outsourced-vehicle-quote | feat/r-9-18-delivery-fee-grid | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); append-only quote table, RPC records the approver, audit trigger, Law 3 immutability; money-visible read only; needs 0010 and 0246 |
| 0251 | O-28b S2 | waiting-charge-line | feat/r-9-18-delivery-fee-grid | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: written, not applied (N-5); add_waiting_charge_line() adds a flat Service line, appends to a Draft invoice, refuses an issued one (R-03); conditional audit trigger; needs 0010 and 0168 |
| 0252 | T2-23 | allow-overbooking-on-chosen-products | feat/t2-23-product-overbooking-0245 | verified |
| 0253 | T2-24 | temporary-stock-from-partners | lane-a/T2-24-partner-stock-0253 | verified |
| 0254 | T3-14 | draft-invoice-resync-integrity-and-settlement-numbering | lane-c/T3-14-draft-invoice-full-settlement | verified (check:pglite 252/252 + check:lifecycle 93/93 Step L92) |
| 0255 | T7-02 | booking-site-and-public-catalogue | lane-c/T7-03-online-booking-requests-and-client-portal | verified (check:pglite 257/257 + check:lifecycle Step L93) |
| 0256 | T7-04 | booking-requests-and-staff-queue | lane-c/T7-03-online-booking-requests-and-client-portal | verified (check:pglite 257/257 + check:lifecycle Step L94) |
| 0257 | T7-03 | client-accounts-and-portal-binding | lane-c/T7-03-online-booking-requests-and-client-portal | verified (check:pglite 257/257 + check:lifecycle Step L95) |
| 0258 | T7-05 | payment-intents-and-fonepay | lane-c/T7-15-payment-link-from-any-booking | verified (check:pglite 257/257) |
| 0259 | T7-15 | payment-link-from-any-booking | lane-c/T7-15-payment-link-from-any-booking | verified (check:pglite 257/257 + check:lifecycle 97/97 Step L96) |
| 0260 | T7-07 | online-payment-refunds-and-reconciliation | lane-c/T7-07-refunds-and-reconciliation | applied to live 22 Nov (schema_migrations, read 18 Dec 2026). No row on staging: staging is behind live on this number. Previously: verified (check:pglite 258/258 + check:lifecycle 98/98 Step L97) |
| 0261 | T9-02 | external-holds-and-double-booking-prevention | lane-a/T9-02-cutover-holds-prevention | applied to live 22 Nov (schema_migrations, read 18 Dec 2026). No row on staging: staging is behind live on this number. Previously: verified (check:pglite 259/259 + check:lifecycle 99/99 Step L98) |
| 0262 | T7-14 | online-booking-away-mode | feat/t7-14-away-switch-20261122 | applied to staging and live (schema_migrations, read 18 Dec 2026). Previously: VERIFIED locally in PGlite (check:pglite 260/260, check:lifecycle 100/100 L99, test:away-mode-db-gate 25/25); UI wired; no staging/production apply authorized |

## Expected migrations (not yet claimed)
