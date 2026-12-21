# RC-12 Defect Register

| ID | Severity | Description | Status |
|---|---|---|---|
| `0319` inline revert | P1 | Missing `drop view if exists` in `0319` inline `-- REVERT` | **FIXED** (`8ab4cab7b`, 6/6 PASS) |
| Windows smoke `pwsh` | P0 (CI) | `mac-pr-verification.yml` used `shell: pwsh` instead of `powershell` | **FIXED** (`910d5c150`, run `50792433315` PASS) |
| Legacy `damage_findings_v` | P1 | `fetchApprovals` failed when `declined_at` absent | **FIXED** (`560f757c`, 2/2 PASS) |
| `OS-035` (`R-1220.5`) | P1 | `deposit.release` / online refund allow non-Owner roles | **OPEN** (pending owner decision) |
