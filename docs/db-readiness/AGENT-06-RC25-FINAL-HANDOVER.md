# AGENT-06 — RC25 Final Handover

- **Date:** December 25, 2026
- **RC25 Consolidation Branch:** `rc25/final-consolidation-20261225` (`C:/Users/use/worktrees/rc25-final-20261225`)
- **Preserved References:**
  - Certified RC24 SHA: `725373daafcc526f6c6b288bcbd72495a28b12c2` (`725373da`)
  - Infrastructure Closure SHA: `eb731b8d8893d9dfc7fee32f86bff26eb08a270c` (`eb731b8d`)
  - Recovery Tag: `backup/rc24-certified-725373da`

---

## 1. Handover Checklist & Exact Evidence

| Task | Status | Exact Evidence |
|---|---|---|
| Transfer both PG17 concurrency suites to RC25 | **DONE** | `scripts/test-rc24-owner-concurrency-pg17.mjs` and `scripts/test-rc24-financial-auth-concurrency-pg17.mjs` updated for `0382` two-party workflow and verified in `C:/Users/use/worktrees/rc25-final-20261225`. |
| Reuse authorized disposable PG17 cluster setup | **DONE** | Disposable PG 17.12 clusters on `127.0.0.1:55488`, `55489`, `55490` (isolated in `%TEMP%`, dropped in `finally{}`). |
| Execute concurrency tests against latest UAT migrations (`0001..0388`, `382` files) | **DONE** | `test-rc24-owner-concurrency-pg17.mjs` (**5/5 PASS**) + `test-rc24-financial-auth-concurrency-pg17.mjs` (**4/4 PASS**). |
| Verify concurrent login lockout (`0383`) & delegated two-party financial approvals (`0382`) | **DONE** | `scripts/test-rc25-uat-concurrency-and-rollback-pg17.mjs`: Login lockout (**PASS**: Session B blocked on `FOR UPDATE`, 5th attempt locks, Session B sees `locked=true`); Delegated approvals (**PASS**: Owner self-approval refused with `GATE:gate.financial.self_approval`, Session B blocked then returned `already_decided`, `1` `payment_reversals` row). |
| Full PG17 migration & rollback rehearsal | **DONE** | Reverted `0388..0380` cleanly on PG 17.12 and re-applied `0380..0388` (`9` migrations) cleanly (`0` errors). |
| Resolve scheduled Google Drive authentication | **BLOCKED (Owner Auth)** | `gdrive auth status` is `Not logged in` outside Antigravity's interactive plugin shim (`GCLI_ACCESS_TOKEN` unset in Task Scheduler). Unattended `BabinRentalsOS-DBBackup-Regular-6h` failed at `12:02:14` with `no credentials found: run 'gdrive auth login' to log in, or set GCLI_ACCESS_TOKEN` (`LastResult=267014` at `18:00:01`). |
| Verify actual unattended remote backup success | **BLOCKED (Depends on gdrive auth)** | Awaits persistent `gdrive` / `GCLI_ACCESS_TOKEN` credential under `Principal.UserId=use` for Task Scheduler. |
| Separate local and remote backup health reporting | **DONE** | `scripts/check-backup-freshness.ps1` now reports `local` and `remote` (`gdrive readonly tree`) independently: `-Tier daily` reports `local.status=HEALTHY` (`2026-12-25T03-00-06Z`, `13.46h`) and `remote.status=HEALTHY` (`2/2` `.enc` artifacts present). |
| Verify actual external failure notification delivery | **BLOCKED (Owner Input)** | `BABIN_BACKUP_ALERT_WEBHOOK` is unset; local alert JSON delivery verified (`failure_regular_2026-12-25T07-48-39Z.json`), external HTTP delivery awaits Owner-approved webhook URL. |
| Update Auth/Edge recovery inventory for `auth-login-gate` | **DONE** | `docs/db-readiness/AGENT-04-AUTH-EDGE-RECOVERY-INVENTORY.md` updated to include `auth-login-gate` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`). |
| Verify offline recovery of required secrets without displaying values | **DONE** | Verified `C:\Users\use\BabinBackupKeys\recovery.key` exists (`Test-Path = True`, owner-only ACL); zero secret values printed. |
| Complete physical Mac restoration when available | **BLOCKED (Host Unreachable)** | Mac unreachable from Windows host; step-by-step runbook ready in `docs/db-readiness/AGENT-06-MAC-RESTORE-RUNBOOK.md`. |
| Final verification on exact consolidated RC25 SHA | **IN PROGRESS / LOCAL** | Local PG17 concurrency + rollback + backup health + lint/typecheck verified; full `npm run gates` and hosted CI await final consolidated RC25 SHA authorization. |
