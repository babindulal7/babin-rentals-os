# RC-10 Windows Root Cause

**Workflow:** `Windows PR smoke` (`.github/workflows/mac-pr-verification.yml`)
**Failed Run:** `50787501185` (https://github.com/babindulal7/babin-rentals-os/actions/runs/50787501185)
**Runner:** `BABIN-WIN-01` (`[self-hosted, Windows, X64]`)

## Exact Failure
- **Step:** `Runner startup preflight (before checkout)` (and secondary failure in `Scope and runner evidence`)
- **Error:** `##[error]pwsh: command not found`
- **Root Cause:** `.github/workflows/mac-pr-verification.yml` specified `shell: pwsh` (PowerShell 7+), which is not installed on `BABIN-WIN-01`'s system PATH. `BABIN-WIN-01` has Windows PowerShell 5.1 (`C:\WINDOWS\System32\WindowsPowerShell\v1.0\powershell.exe`), which `windows-pg17-concurrency.yml` already uses via `shell: powershell`.

## Repair
- Replaced all 6 `shell: pwsh` occurrences in `.github/workflows/mac-pr-verification.yml` with `shell: powershell` (commit `910d5c150` on `integrate/release-rc-20261221`).
