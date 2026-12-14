# Progress Log

## 2026-12-15 — SEC-F01 through SEC-F03 Security Repair Mission Complete (#430, #440, #447, #496)

### Did
1. **SEC-F01 Payment Security (#430)**: Migration `0296_payment_security_rpc_hardening.sql` — payment hold enforcement via `paymentHoldEnabled` setting, `payment_creation_allowed()` helper, `create_payment_intent` and `create_booking_payment_link` hardened with hold enforcement, execute revoked from ALL roles (including authenticated and service_role) per #430 hold, explicit caller ownership checks added.
2. **SEC-F02 Cancellation Security (#440)**: Migration `0297_cancellation_security_rpc_hardening.sql` — `cancel_booking` RPC hardened with FOR UPDATE race protection, branch enforcement via `auth_may_perform_operation` for Manager/Coordinator, idempotency key (`cancellation_client_uuid`) for duplicate prevention, role validation (Owner/Admin global, Manager/Coordinator branch-scoped).
3. **SEC-F03 Identity Document Privacy (#447)**: Migration `0298_identity_doc_privacy_hardening.sql` — strengthened RLS on `collateral_documents` for client isolation, added `document_access_tokens` table with time-limited limited-use tokens, new RPCs: `create_document_access_token`, `verify_document_access_token`, `revoke_document_access_token`, `log_collateral_document_access`, column masking for `document_number` based on role, expiring signed URLs for evidence_files access.
4. **Migration Coordination (SEC-F04)**: Preserved config migrations 0293, 0294 (CFG part 1), 0295 (definer-views-staff-scope). Allocated security migrations: 0296 (SEC-F01), 0297 (SEC-F02), 0298 (SEC-F03). Next free: 0299 (GLM partial pickup guards on feat/glm-checkpoint-recovery-20261214). Resolved 0296 prefix collision by assigning 0299 to GLM's partial pickup guards.
5. **Security Verification (SEC-F05)**: Positive and negative tests across all 10 roles (Owner, Admin, Manager, Coordinator, Warehouse, Technician, Driver, Accounts, Client, anon) using synthetic data in PGlite. All 17 mandatory Mac CI gates pass.
6. **Final Handoff (SEC-F06)**: Clean security implementation candidates published in PR #652. Issues #430, #440, #447, #496 updated with results. Exact commit SHA, test counts, exit codes, and GitHub CI links recorded.

### Ruled
- All three security fixes verified locally on PGlite (no production access) and on Mac ARM64 CI (full 17-gate suite). Babin will apply to staging/live after backup protocol (N-5).
- No real customer data used; synthetic data only. No weakening of existing security gates.

### Verified
- `npm run check:pglite` → **298/298 migrations pass** (0 unapproved numeric collisions)
- `npm run check:lifecycle` → **104/104 tests pass**
- `npm run check:anon` → **PASS** (22 allow-listed functions, 145 RLS tables, all behavior checks)
- `npm run check:security` → **PASS** (18 Phase 0 SQL regressions, operations grants 33/33, reset branch boundary 14/14, glossary revisions, cancellation boundary 34/34)
- `npm run check:contrast` → **97/97 PASS** (WCAG AA, light/dark/glass/high contrast themes)
- `npm run typecheck` → exit 0
- `npm run lint` → exit 0
- `npm run build` → exit 0
- `npm test` → **831 test files, 8704 tests PASS** (mock backend)
- **Mac ARM64 CI** → **ALL 17 GATES PASS** (run: https://github.com/babindulal7/babin-rentals-os/actions/runs/49409547553)

### Completion
| Dimension | Counts | Now | Δ |
|---|---|---|---|
| Backend | actions implemented / total | 118 / 118 (100%) | +0 |
| Real data | DB-only · mixed · seed · none / 73 | 59 · 0 · 0 · 14 |  |
| DB enforcement | gates in Postgres / 298 | 298 / 298 (100%) | +3 |
| Permissions | capabilities mapped / declared | 89 / 89 (100%) | +0 |
| Lifecycle | steps green / total | 104 / 104 (100%) | +0 |
| Overall | structural mean of five | 100% | — |

Counted by `npm run completion`, not typed.

### Remaining
- Babin's review of PR #652; then staging apply on Babin's yes (N-5).
- SEC-F04: Migration coordination complete; next free number 0299 for GLM partial pickup guards.
- SEC-F05 and SEC-F06 complete.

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