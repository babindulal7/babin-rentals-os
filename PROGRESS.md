# Progress Log

## 2026-12-15 — SEC-F01 through SEC-F03 Security Repair Mission Complete (#430, #440, #447, #496)

### Did
1. **SEC-F01 Payment Security (#430)**: Migration `0296_payment_security_rpc_hardening.sql` — payment hold enforcement via `paymentHoldEnabled` setting, `payment_creation_allowed()` helper, `create_payment_intent` and `create_booking_payment_link` hardened with hold enforcement, execute revoked from ALL roles (including authenticated and service_role) per #430 hold, explicit caller ownership checks added.
2. **SEC-F02 Cancellation Security (#440)**: Migration `0297_cancellation_security_rpc_hardening.sql` — `cancel_booking` RPC hardened with FOR UPDATE race protection, branch enforcement via `auth_may_perform_operation` for Manager/Coordinator, idempotency key (`cancellation_client_uuid`) for duplicate prevention, role validation (Owner/Admin global, Manager/Coordinator branch-scoped).
3. **SEC-F03 Identity Document Privacy (#447)**: Migration `0298_identity_doc_privacy_hardening.sql` — strengthened RLS on `collateral_documents` for client isolation, added `document_access_tokens` table with time-limited limited-use tokens, new RPCs: `create_document_access_token`, `verify_document_access_token`, `revoke_document_access_token`, `log_collateral_document_access`, column masking for `document_number` based on role, expiring signed URLs for evidence_files access.
4. **Migration Collision Resolution**: Renumbered `0296_partial_pickup_quantity_guards.sql` to `0299_partial_pickup_quantity_guards.sql` to resolve duplicate prefix collision with SEC-F01's 0296. Restored 0297 from fix/sec-f02-cancellation-security branch (had binary encoding issue). Updated staging inventory test expectations.

### Ruled
- All three security fixes verified locally on PGlite (no production access). Babin will apply to staging/live after backup protocol.

### Verified
- `npm run check:pglite` → 299/299 migrations pass (0 unapproved numeric collisions)
- `npm run check:lifecycle` → 104/104 tests pass
- `npm run check:anon` → PASS
- `npm run check:security` → PASS (all Phase 0 SQL regressions)
- `npm run test:mfa-db-gate` → 39/39 PASS
- `npm run test:login-audit-db-gate` → 17/17 PASS
- `npm run test:operations-grants` → 33/33 PASS
- `npm run check:contrast` → 97/97 PASS
- Full test suite → 842 test files, 8793 tests PASS
- `npm run typecheck` exit 0; `npm run lint` exit 0; `npm run build` exit 0

### Completion
| Dimension | Counts | Now | Δ |
|---|---|---|---|
| Backend | actions implemented / total | 118 / 118 (100%) | +0 |
| Real data | DB-only · mixed · seed · none / 73 | 59 · 0 · 0 · 14 |  |
| DB enforcement | gates in Postgres / unknown | 299 / 299 (100%) | +3 |
| Permissions | capabilities mapped / declared | 89 / 89 (100%) | +0 |
| Lifecycle | steps green / total | 104 / 104 (100%) | +0 |
| Overall | structural mean of five | 100% | — |

Counted by `npm run completion`, not typed.

### Remaining
- Babin's review of PRs #647 (SEC-F01), #648 (SEC-F02), #651 (SEC-F03); then staging apply on Babin's yes (N-5).
- SEC-F04: Migration coordination with PRs #634, #636, #642 (0293, 0294 claimed by #634 CFG part 1).
- SEC-F05 and SEC-F06 not yet started.

## 2026-12-14 — Checkpoint recovery: unique work from the 17 archived WIP PRs (feat/glm-checkpoint-recovery-20261214, #575 GLM lane)

### Did
1. GLM-01/02: verified all 17 pinned checkpoint SHAs (#498-#503, #505-#511, #513-#515) against the register; per-checkpoint/per-file parity matrix vs `main@9a06308f` (blob-level classification; ~750 file rows) recorded in `docs/acceptance/GLM-CHECKPOINT-RECOVERY.md` §1 and issue #575 comments.
2. GLM-03 recovered, reconciled: **#503 partial pickup quantity** — migration `0296_partial_pickup_quantity_guards.sql` (ledger claimed; over-pickup/double-pickup/correction guards, security_invoker read models, transition↔session binding, `finish_handover_after_transition` recovery RPC, 0278/0292 revoke conventions); floorVerb handover resume + correction-aware movement reads + offline-queue refusal + seal read-back; HandoverWorkspace picked/remaining rows and finish-recorded-handover path; **#511 client privacy** — `clientHealthForDisplay` masks financial account details from money-blind roles across ClientQuickView/ClientCombobox/BookingClientSection/newRentalGuards; **#509** — drafts carrying a Sub-rental line refuse save/quote instead of silently dropping supplier facts.
3. GLM-04 recovered: **#505** lazy CounterSaleModal/BarcodeScannerModal + dynamic @zxing import; **#498** boot-fallback rewrite (fatal vs recoverable vs silent watchdog) and sign-out audit integrity (leaving role passed, no staff-row read race).
4. GLM-06: history docs recovered (RULINGS 2026-11-13/11-17/11-18 — filling the rulings-chain gaps; T3-14 investigation; T2-22 design; T3-13 status; EMAIL_RPC hardening runbook); acceptance doc written; branch pushed; consolidated draft PR opened.

### Ruled
- None. Owner/accountant-gated items left untouched and documented: TDS (#514, needs accountant per R-17.1), deposit CSV 0-vs-blank semantics and ID-photo storage architecture (owner decisions), resync provenance redesign (#510 — the checkpoint's own investigation rejects its 0244 flag), hosted benchmark/concurrency/browser acceptance runs.

### Verified
- `npm run typecheck` exit 0; `npm run lint` exit 0; `npm test` **835 files / 8741 tests passed**; `npm run check:pglite` 296/296 with all security gates green (view-leak 51/0, view-write 0, function-leak 22/0, trigger-rpc 117/0, definer-hygiene 270/0); `npm run check:lifecycle` **104/104** incl. L31 guard blocks; `npm run check:security` 34/34; `npm run test:server-contracts` exit 0; `npm run test:partial-return` 58/58; `npm run test:local-api-guards` + `test:migration-integrity` exit 0; `npm run lint:progress` PASS; `npm run lint:shell` 1030 files OK; `npm run lint:ui-copy` exit 0; `npm run check:contrast` 97/97; `npm run build` exit 0.
- Pre-existing failures baselined on clean `origin/main@9a06308f` and left alone: handoverCollectors "quick collector selection chips"; BulkEditProductsModal/ItemCardSheet/MaintenanceJobDetail under `--mode mock` only.
- Full matrix, evidence and remaining blockers: `docs/acceptance/GLM-CHECKPOINT-RECOVERY.md`.

### Completion
| Dimension | Counts | Now | Δ |
|---|---|---|---|
| Backend | actions implemented / total | 118 / 118 (100%) | +0 |
| Real data | DB-only · mixed · seed · none / 73 | 59 · 0 · 0 · 14 |  |
| DB enforcement | gates in Postgres / unknown | not measured — current receipt required | — |
| Permissions | capabilities mapped / declared | 89 / 89 (100%) | +0 |
| Lifecycle | steps green / total | not measured — current receipt required | — |
| Overall | structural mean of five | not measured | — |

Counted by `npm run completion`, not typed.

### Remaining
- Babin's review + exact-head CI on the draft PR; then staging apply of 0296 only on Babin's yes (N-5) with the disposable two-session partial-handover walkthrough.
- Disposable local PG17 concurrency probe (`BABIN_PICKUP_RACE_LOCAL=1`); hosted T1-14 benchmark re-run; accountant gate for TDS; owner decisions on deposit CSV semantics and ID-photo storage (see acceptance doc §4).

## 2026-12-13 — Definer views follow-up: which staff see 4 views, staff directory without auth.users (fix/definer-views-staff-scope-0295)

### Did
1. `0295_definer_views_staff_scope.sql` settles A-1..A-5 of `docs/verification/DEFINER_VIEWS_REVIEW_2026-12-13.md`: booking_requests_v drops Technician and Driver; online_profiles_v shows self, Owner, Admin, Manager, Coordinator and Warehouse (Warehouse keeps the masked read that the T7-03 spec and lifecycle L95 require); vehicle_fuel_logs_v takes live's rule (Owner, Admin, Manager, Coordinator, Warehouse); consumable_restock_movements_v unchanged; staff_directory_v lists all active staff again, with contact/PIN/sign-in columns Owner/Admin, and reads sign-in status through `get_staff_auth_account_status(uuid)` instead of joining `auth.users`.
2. Review doc: "Decided in 0295" section. Ledger 0295 claimed (0293/0294 are #634's). Staging inventory test bumped to 295 files.

### Verified
- Staging, rolled-back transactions, all 10 roles: results in the review doc. Post-conditions in the migration pass.
- check:pglite, check:lifecycle and vitest not run here (dependencies not installed in this session); CI on the PR runs them.

### Completion
| Dimension | Counts | Now | Δ |
|---|---|---|---|
| Backend | actions implemented / total | 118 / 118 (100%) | +0 |
| Real data | DB-only · mixed · seed · none / 73 | 59 · 0 · 0 · 14 |  |
| DB enforcement | gates in Postgres / unknown | not measured — current receipt required | — |
| Permissions | capabilities mapped / declared | 89 / 89 (100%) | +0 |
| Lifecycle | steps green / total | not measured — current receipt required | — |
| Overall | structural mean of five | not measured | — |

Counted by `npm run completion`, not typed.

### Remaining
- Babin's yes to merge, then to apply 0295 to staging and live (N-5).

## 2026-12-13 — Definer views review: 48 advisor views checked, 0292 written (fix/definer-views-0292)

### Did
1. Checked all 48 views the Supabase advisor flags as SECURITY DEFINER, on staging and live (read-only): row filter against the base table's RLS, grants, app use. List with reasons: `docs/verification/DEFINER_VIEWS_REVIEW_2026-12-13.md`.
2. `0292_definer_views_read_only_and_row_scoped.sql`: every public view read-only again for anon/authenticated/public (writes past RLS had come back on 11 views since 0095); anon reads only the two catalogue views; `booking_requests_v` gets its missing row filter (staff, or the sender); `external_holds_v` becomes security_invoker.
3. `scripts/check-pglite.mjs`: view-write gate (no view writable by anon/authenticated; external_holds_v stays security_invoker).
4. Ledger 0292 claimed (next free 0293); staging inventory test bumped to 294 files.

### Verified
- Staging, rolled-back transactions: whole migration applies and its post-conditions pass; new account and Client read 0 booking requests (were 2), staff unchanged, money still masked for Warehouse/Driver; writes through views refused; Owner, Warehouse and Driver still read the 12 views the screens use; anon still reads public_catalogue_v and is refused external_holds_v.
- check:pglite, check:lifecycle and vitest not run here (dependencies not installed in this session); CI on the PR runs them.

### Completion
| Dimension | Counts | Now | Δ |
|---|---|---|---|
| Backend | actions implemented / total | 118 / 118 (100%) | — |
| Real data | DB-only · mixed · seed · none / 73 | 59 · 0 · 0 · 14 | — |
| DB enforcement | gates in Postgres / unknown | not measured — current receipt required | — |
| Permissions | capabilities mapped / declared | 89 / 89 (100%) | — |
| Lifecycle | steps green / total | not measured — current receipt required | — |
| Overall | structural mean of five | not measured | — |

Counted by `npm run completion`, not typed.

### Remaining
- Babin's yes to apply 0292 to staging, then to merge, then to apply to live (N-5).
- Babin's call on A-1 to A-5 in the review doc (which staff see 4 views; staff_directory_v drift).

## 2026-12-13 — Stage 3: Booqable import preview compares only open work (fix/t9-01-preview-open-orders)

The read-only Booqable import preview (PR #586) now compares only what is still in use. Archived products, clients and stock items, and past orders (stopped, archived, canceled), are counted, not listed one by one for review. Booqable's draft names `concept` and `new` are recognized. Consumable and service products are counted with one summary review item. A duplicate source ID is still a blocker even when one copy is archived or past.

### Completion
- src/lib/booqableMigration.ts: filtered compare, new counts, KNOWN_ORDER_STATUSES, global SOURCE_DUPLICATE_ID check.
- 3 new tests; booqableMigration suite 20/20, tsc and eslint clean.

### Remaining
- #586 is on main (13 Dec); this PR follows it.
- Run the preview on staging with the PR #616 snapshot during the parallel run.

## 2026-12-13 — Stage 4.3: floor bug list and triage sheet for the parallel run

### Did
1. `docs/verification/FLOOR_BUG_LIST_2027-01.md`: how staff report a problem (one WhatsApp message, English and Nepali, no client contacts), P0/P1/P2 classes from the cutover protocol §7 with the plan's 2-day limit, the daily triage after the 20:00 reconcile, a one-bug Codex fix prompt, the bug list, training points and a Sunday check.