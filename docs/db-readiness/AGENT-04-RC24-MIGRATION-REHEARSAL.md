# AGENT-04 — RC24 Migration Rehearsal (Task 4)

**Date:** December 25, 2026  
**Status:** **BLOCKED ON AGENT 1 (PR #721 `CONFLICTING`)**

---

## 1. PR #721 Status Check

- Checked `gh pr view 721`:
  - Branch: `rc24/certified-repair-20261225`
  - Head SHA: `7acee0c3800fdde134d39707ace4b90acff1e352`
  - State: `OPEN`, `mergeable: CONFLICTING` (`updatedAt: 2026-12-25T02:19:57Z`)
- **Verified Fixes Already Present in `7acee0c3`:**
  - `0380_sole_owner_purchase_self_approval.sql` fixed (`c_owner_threshold := 50000.00` rupees, `greatest(total_estimated_cost, quantity * estimated_unit_cost)`, `count_active_owners_locked()` with `SECURITY DEFINER`, `pg_advisory_xact_lock`, `FOR SHARE`).
  - `0330`/`0331` vs `0368`/`0369` duplicates cleaned up.
- **Why Rehearsal Is Held:** Agent 1 has not yet resolved the merge conflict against `main` to produce a conflict-free certified candidate SHA.

---

## 2. Rollback & Forward-Recovery Plan (Ready for Execution)

- Once Agent 1 pushes a conflict-free certified SHA:
  1. Restore `production_backup_2026-12-25T03-00-06Z.dump` into isolated `babin_rc24_rehearsal`.
  2. Apply all genuinely pending migrations (`0293–0303`, `0319`, `0321`, `0323–0380`) in order.
  3. Verify financial integrity, RLS policies, grants, and populated synthetic data preservation.
  4. Verify inline `-- REVERT` / `supabase/rollbacks/` scripts on a clean snapshot before any staging/production approval.
