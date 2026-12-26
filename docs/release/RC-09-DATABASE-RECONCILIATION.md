# RC-09 Database Reconciliation

**Local inventory:** 328 migration files (`0001`–`0329`, skipping `0175`, `0299`, `0304`, `0320`), 0 unapproved numeric collisions.
**PGlite verification:** `328/328` applied, `0` failed; `130/130` lifecycle steps green; `6/6` inline rollback verifications (`0298`, `0300`, `0301`, `0315`, `0316`, `0319`) PASS.

## Live & Staging Comparison
- **Status:** **BLOCKED** in this shell (`SUPABASE_ACCESS_TOKEN` / `.env.local` / `psql` unavailable).
- **Last observed read-only state (20 Dec 2026):** 309 `schema_migrations` rows on staging (`klhmsrunqrdxjudyhnkm`) and production (`sxguwvgoserhdolewibb`), plus staging-only `0293, 0294, 0296, 0297, 0303`.

## Ordered Staging Rehearsal Plan (Pending Owner Approval)
1. Fresh staging backup.
2. Catch-up `0260`, `0261` on staging.
3. Apply Batch 2 (`0293, 0294, 0296, 0297, 0298, 0300, 0301, 0303`; hold out `0291` and `0302`).
4. Apply `0306`–`0319` (`0305` already on staging/live).
5. Apply `0321`–`0329` in order (`0322` already on staging/live).
6. Run `docs/live/batch-2/POST_CHECKS_2026-12-18.sql` and verify before any production step.
