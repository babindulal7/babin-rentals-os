# RC-21 Blockers

1. **BL-01 (P0 Gate — Credentials):** `SUPABASE_ACCESS_TOKEN`, staging URL, and 9-role credentials unavailable for hosted staging DB rehearsal and 9-role browser acceptance.
2. **BL-02 (P1 — Policy/Code):** `OS-035` (`R-1220.5` Owner-only refund/deposit release fallback) and concurrent RC-17 uncommitted edits in working tree.
3. **BL-03 (P2 — Local `npm ci`):** Windows `EPERM` on locked `.node` binary in `node_modules`.
