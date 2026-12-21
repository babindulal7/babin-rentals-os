# RC-14 Remaining Blockers

1. **BL-01 (Credentials):** `SUPABASE_ACCESS_TOKEN` / staging credentials unavailable for hosted staging DB rehearsal and 9-role browser acceptance.
2. **BL-02 (Policy / Owner):** `O-69`, `O-78`–`O-81`, `R-1220.5` (`OS-035`), PR #682 closure authorization, and `backup/local-wip-20261221` 8 remaining files.
3. **BL-03 (Local Windows `test:coverage`):** Vitest worker `onTaskUpdate` RPC timeout under Windows load (all 9,222 tests passed in `task-410`; Mac CI `50787494281` passed).
