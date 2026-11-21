# Batch 1 live apply plan (T1-10) — prepared, not applied

**Date:** 21 November 2026 (Nepal Time)
**Card:** T1-10 · Live batches (Babin applies)
**Branch:** `lane-a/T1-10-live-batches-babin-applies`
**Target:** production `sxguwvgoserhdolewibb` — **Babin only** (Rule N-5)
**Status:** **PREPARED — NOTHING APPLIED.** Runner manifest extended to 0177; staging rehearsal, backup receipt and live apply are Babin's steps.

---

## 1. Gates that must close before Batch 1 runs

The card says Batch 1 needs **T1-03 ✅ T1-06**, and every live window needs a fresh validated backup (T1-01).

| Gate | Card status today | Required before apply |
| --- | --- | --- |
| T1-03 · Settle the ledger | **done** — reconciled 20 Nov ([`LEDGER_RECONCILIATION_2026-11-20.md`](LEDGER_RECONCILIATION_2026-11-20.md)) | met |
| T1-06 · Storage scoping accepted on staging | **doing** — staging Storage API/RLS acceptance not yet evidenced | **open** |
| T1-01 · Fresh production backup + restore drill | **doing** — CSV snapshot secured; full `pg_dump` SQL backup + `check:dump` receipt still required | **open** |
| T1-11 · Live smoke test per role | **todo** | needed *after* apply, before any file is marked `PRODUCTION-VERIFIED` |

Batch 1 must not run while T1-06 or the T1-01 dump receipt is open.

## 2. Exact batch (18 files, applied in number order)

| # | File | SHA-256 |
| ---: | --- | --- |
| 1 | `0157_audit_triggers_for_trigger_less_tables.sql` | `dd4cd632c4833c3554e11d495285167871b1e90808234e9d2e5b6ab6d4023d52` |
| 2 | `0158_settings_table.sql` | `5b21eabd5c8321960bc019cf90cade98ef1e0054275071d196b77b6d9a5218e9` |
| 3 | `0159_saved_views.sql` | `6d9189383793a63dbd6bdb25fe086a5dfa28d72821069aad55f88cd7be691b05` |
| 4 | `0160_pricing_structures.sql` | `6a6973ad236ab2601b9001db9c5b213c4081e194e168ab0cc6fff458e1fe9af5` |
| 5 | `0161_grant_booking_project_type.sql` | `d8ab988099b21514cb95c40974afba2bce0f5b85b4c0bba5332dc2e9a843cbd5` |
| 6 | `0162_grant_non_money_columns.sql` | `af285b87d93b43d72499dcd8ffdde4dd4118f82b1fe25c98b3960e4684679025` |
| 7 | `0165_delivery_jobs_and_event_rpc.sql` | `e46e9ccb4fb76593333eef01d921c2da185f20462a3fd82d6315c7c37a7d2c4b` |
| 8 | `0166_booking_transport_dispatch.sql` | `2952d80dcf6a1597609f45be127612512424a96268afdc132ac9ccfe7fd38de8` |
| 9 | `0167_rental_revert_archive.sql` | `48d1a83aa38284ffc5fbfa53cba8aa5e441bdea3e604eb62d1f27b17b4d2abb3` |
| 10 | `0168_booking_line_totals_and_breakdown.sql` | `f567f95d108a5917b5b960cfd7c229f2d5f865c441ac3232d6e816d340c0ea73` |
| 11 | `0169_pin_intel_and_guard_search_paths.sql` | `4996d8ffd028c7259e7a07112a79da5ad78e011436fb21b9cac170fbdcca85a0` |
| 12 | `0170_astra_phase0_authorization.sql` | `1ddc6077f29cf880fa9fe6b1a5fdcd57cc9accbf9a6ff441a66c08d53a9a7558` |
| 13 | `0171_operations_branch_grants.sql` | `e0900a3eb4d9fa456ac427fd2a8983852cf7406fd3535e1b263107e5de41d9f5` |
| 14 | `0172_reset_branch_write_boundary.sql` | `7875ae27af3f80350540b7ba61a5e8dc0296c9be713370c1df626a8ef06bc76c` |
| 15 | `0173_section_saves_and_unit_lifecycle.sql` | `ff62ef2775e44d50e29b5249a1c0e3ccf33f0c423bb96d17ba3ece2997db53ef` |
| 16 | `0174_change_client_membership.sql` | `34ec91daeb114f6b5ca0b60e755b7d9ee507eb137500b83b2d3d2f05ef2a9b4b` |
| 17 | `0176_partial_return_reservation_release.sql` | `4f2930d8b73d30ce4ec8cac9cb2da52f9cba8653d470e3fc4fce8aafa6793985` |
| 18 | `0177_verified_return_reservations.sql` | `81298633b9bb9fbec883b7f955ec4c4c560d1dc4878af2765b5e3a395857e70c` |

**Not in Batch 1:**

- `0163_close_six_anon_business_rpcs.sql` — Batch 0, applied to production by Babin on 21 Nov (T1-04).
- `0164_booking_discount_vat_payment_integrity.sql` — already in the live ledger (Batch 0-era).
- `0175` — intentionally unused; the file that took it was renumbered to `0177` on 25 Oct ([`docs/plans/MIGRATION_LEDGER.md`](../plans/MIGRATION_LEDGER.md)).
- `0178_quantity_only_reset.sql` and later — Batch 2 (migrations merged from T2–T5, T8 by 3 Jan 2027).

The runner manifest is a superset (0157–0169 + 0170–0174, 0176, 0177 = 20 entries) and skips applied files by live-ledger name, so 0163 and 0164 are never re-run; on today's live ledger the pending set is exactly these 18 files.

## 3. What the runner does (already reviewed, unchanged)

`scripts/cutover-user-run.mjs` (called by `scripts/cutover-0157-0167-USER-RUN.ps1`, retained filename):

- refuses anything except the `sxguwvgoserhdolewibb` direct connection or session pooler on port 5432 with TLS verification;
- requires a backup file whose SHA-256 matches the recorded value **and** a passing `scripts/check-dump.mjs` run;
- takes `pg_try_advisory_lock('babin-user-cutover')`, then prints the pending set with per-file SHA-256;
- applies each file in its own transaction with a ledger row, `lock_timeout 10s`, `statement_timeout 120s`, and stops at the first failure;
- prints a `committed` receipt per file; diagnostics and credentials are suppressed on failure.

## 4. Procedure (Babin)

1. **Backup** — fresh `pg_dump` (T1-01), store off-device, record its SHA-256; `check-dump` must pass.
2. **Staging rehearsal** — apply these 18 bodies, in order, against staging `klhmsrunqrdxjudyhnkm` using the transaction-scoped, rolled-back-per-file method recorded in [`STAGING_HOSTED_REHEARSAL_2026-11-12.md`](STAGING_HOSTED_REHEARSAL_2026-11-12.md), after confirming each file's SHA-256 matches the table above. The runner itself cannot target staging — it is hard-pinned to production. Record the rehearsal verdict in this file before continuing.
3. **Apply** — run `scripts/cutover-0157-0167-USER-RUN.ps1`; paste the pending-set JSON and the per-file committed receipts into this file.
4. **Verify** — run [`POST_CUTOVER_CHECKS_2026-10-17.sql`](POST_CUTOVER_CHECKS_2026-10-17.sql), refresh the live ledger snapshot (`docs/live/schema_migrations_<date>.txt`), then run the T1-11 per-role smoke test.

## 5. When a file counts as done

`PROGRESS.md` marks each file `APPLIED` + `PRODUCTION-VERIFIED` only after step 4 passes for that batch. A green staging rehearsal alone is not production verification.

## 6. Undo path

- **Primary:** restore the validated backup from step 1. That is the sanctioned undo for N-5 batches, and it is the only complete one.
- `supabase/rollbacks/0164_restore_prechange_functions.sql` is the only targeted rollback script in the repo; 0164 is not in this batch.
- 0170–0177 create tables, policies, grants and triggers without a down-script. **Decision needed from Babin:** accept backup-restore as the undo path for this batch, or ask for targeted rollback scripts before applying.

## 7. Waiting on Babin

- [ ] Close T1-06 (staging Storage acceptance) — Batch 1 precondition.
- [ ] Produce the full `pg_dump` SQL backup + `check:dump` receipt (T1-01).
- [ ] Run the staging rehearsal of the 18 files and record the verdict here.
- [ ] Confirm the undo path in §6.
- [ ] Apply Batch 1 in a planned window and paste the receipts here.
