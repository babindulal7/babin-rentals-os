# RC25 — Final Integration Report (2026-12-25)

Branch: `rc25/final-consolidation-20261225` (isolated worktree `C:/Users/use/worktrees/rc25-final-20261225`)  
No merge, push, deploy, production write, backup deletion, or hosted migration performed (N-5).

## 1. Source Candidates Reconciled
| Candidate | Exact SHA | Status |
|---|---|---|
| PR #722 (`rc24/backup-integration-fix`) | `0c67dd6b1f583a12a40fdf9dad5f2cf1a83853ae` | Base ancestor (preserves backup hardening, AEAD storage & escrow docs, gdrive Task Scheduler root cause) |
| PR #723 Phase C (`d4097a217`) | `d4097a21735bcd08d889d518332f8d75251d4156` | Integrated (`0381`–`0383`) |
| PR #723 Phase D (`de823b3fd`) | `de823b3fd97e8a42496501ce877416a8c33b50c6` | Integrated (`0384`–`0386`, `auth-login-gate`, O-87, O-88 engine) |
| PR #723 Phase E (`d16cfd6e5`) | `d16cfd6e504203c33bfa449f056eee57e980820f` | Integrated cleanly (**preserves `0387_o88_booking_pricing_integration.sql`**) |
| Audit Phase F (`336b0d11f`) | `336b0d11f` | **Preserved untouched** in `C:/Users/use/worktrees/phase-f-integration-20261225`; consolidation migration renumbered to **`0388_audit_phase_f_consolidation.sql`** |
| Original Audit Repair (`22664d5a5`) | `22664d5a5` | **Preserved untouched** in `C:/Users/use/worktrees/audit-repair-20261225` |

## 2. Final Migration Collision Resolution (G1)
- PR #723 Phase E claimed `0387_o88_booking_pricing_integration.sql` (`resolve_product_o88_breakdown`, `compute_authoritative_line_total`, `enforce_booking_line_o88_insert`, `booking_line_total_follows_edits`).
- Audit Phase F previously used `0387_audit_phase_f_consolidation.sql`.
- **Resolution:** Zero overlapping functions/triggers/policies. Preserved Phase E `0387` verbatim and renumbered Audit Phase F consolidation to **`0388_audit_phase_f_consolidation.sql`** (+ `supabase/rollbacks/0388_revert.sql`), with BOM-free UTF-8 encoding and updated ledger + staging inventory assertions (`382` files).
- **Verified rollback & reapply:** `Initial apply: 382/382` → `Rollback 0388 + 0387: OK` → `Reapply 0387 + 0388: OK`.
- **Pricing rule key compatibility:** Verified by `uat02PhaseD.test.ts` (TS/PG parity) and `uat02PhaseE.test.ts` (O-88 server-authoritative pricing, manipulated totals rejected, settings revisions enforced).
- **All prior repairs preserved:** backup hardening (`0c67dd6b1`), `auth-login-gate` Edge Function, two-party RLS + trigger defense-in-depth, stricter B-1 branch scope (`Manager`, `Accounts`, `Coordinator`), daily closing `FIN-05..08` (`20k+5k-8k=17k`, Kathmandu TZ, cash-only expenses), `INV-02` missing `sync_state` fail-safe, `BRG-04` reconciliation branch scope, `SYNC-01..03` pagination + active-rental pull, and `SYNC-05` honest toast.
