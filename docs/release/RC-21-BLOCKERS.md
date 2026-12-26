# RC-21 Blockers

1. **BL-01 (P0 Gate — Credentials):** `SUPABASE_ACCESS_TOKEN`, staging URL, Cloudflare Access sign-in, and 9-role credentials unavailable for hosted staging DB rehearsal and 9-role browser acceptance.
2. **BL-02 (CLOSED locally — `764d26300` / `aa5b82934`):** `OS-035` (`R-1220.5` Owner-only deposit release, payment reversal, and online refund fallback) is now enforced in migration `0330` (written & verified locally, NOT applied to staging/live per N-5), RBAC, UI (`OnlineReconciliationWorkspace.tsx`), and lifecycle tests (`L19`, `L97`). RC-17 approval-routing default fix was committed and pushed in `aa5b82934`.
3. **BL-03 (P2 — Local `npm ci`):** Windows `EPERM` on locked `.node` binary in `node_modules`.
4. **BL-04 (P2 — Staging migration drift):** `MASTER_AUDIT.md` notes staging is missing `0304`, `0306`–`0318`, `0319`, `0320`, `0321`, and now `0330` (while `0322` is applied).
