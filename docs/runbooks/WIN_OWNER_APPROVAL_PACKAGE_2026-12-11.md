# Owner approval package: Windows disposable lane (PR #581 line), 11 Dec 2026

Prepared from head `74873917` on `verify/pr581-reconcile-20261210`. Nothing was pushed, merged, applied, started, stopped, dropped or deleted. Each decision below is yours. The lane stays on HOLD until the items marked **blocks activation** are closed.

## A. Host storage (blocks activation)

1. **Docker data root is on exFAT.** D: is `Cine Sewa` (exFAT). Docker Desktop does not support an exFAT data root, and exFAT has no journal. Choose one: move the data root to NTFS, or accept the risk in writing.
2. **No backup of `docker_data.vhdx`.** The only file on D: is `D:\DockerDesktop\disk\docker_data.vhdx` (1.52 GB, modified 11 Dec 02:30). The existing backup covers only the WSL root filesystem. Choose one: take a copy to a different physical disk with a restore test, or accept no backup.
3. **SMART counters are unread.** Run this once, elevated, on the host, and send me the output:

```powershell
Get-PhysicalDisk | Get-StorageReliabilityCounter |
  Select-Object DeviceId,PowerOnHours,ReadErrorsTotal,WriteErrorsTotal,Wear,Temperature
```

4. **Disk paging errors continue.** Event 51 (48 in the last 24 hours) on the T5 USB drive. A clean `chkdsk` does not clear it. Decide whether to replace or re-cable the drive before any data-root move.
5. **Duplicate disk identifier.** The T5 and T7 report the same `UniqueId` `5000000000000001` (event 158). Windows disk identity cannot separate them, so do not use disk identity for ownership.

## B. Engine state changed since 11 Dec (blocks activation)

6. **A Supabase local stack for this project is running.** Engine reports `ready (linux)`. Nine containers (`supabase_*_babin-rentals-os`, up about five hours) and three volumes (`supabase_db_`, `supabase_edge_runtime_`, `supabase_storage_babin-rentals-os`). The runbook rejects any pre-existing project resource. The lane did not start it and has not touched it. Choose one: keep it and the lane stays on hold, or authorise a supervised stop of that stack.
7. **The Docker WSL disk junction is gone.** `%LOCALAPPDATA%\Docker\wsl\disk` does not exist, so the preflight reports "Docker data disk: not found". The VHDX is still on D:. Confirm where Docker is now writing its data before any startup.
8. **Two scratch databases in the running Postgres** (`rebuild_check_9436`, `rebuild_check_24404`), left by failed `check:rebuild` runs. They are gate evidence, so they are kept. Choose: keep, or drop (commands below).

## C. Configuration and seed data (blocks activation)

9. **Accept the merged config profile `47e19111`.** The static preflight passes (22 reviewed changes), but the runbook requires a reviewer to accept this blob. The committed `supabase/config.toml` (`c32d9339`) is unchanged.
10. **Seed privacy in `0012`:** real business PAN/VAT (ends `…7106`), bank account (ends `…0001`; about 30 payment rows in `0047` reference it), the owner's staff-row name (EMP-001), and six company mailboxes at `babinrentals.com`. Decide whether to use separately reviewed synthetic variants. Do not rewrite the reviewed files. Note the originals are already in git history.
11. **Seed privacy in `0047`:** eight personal Gmail addresses. **New finding:** `0047` also contains four company mailboxes on the real `babinrentals.com` domain (`billing@`, `manager@`, `owner@`, `warehouse@`). The 11 Dec review listed only the Gmail addresses and the 32 `.com.np` organisations, so it missed these four. Decide the same question as item 10.
12. **Five other migrations** (`0060`, `0128` with executable identity; `0061`, `0092`, `0094` in comments; `0123` caretaker numbers in comments) also match seed contacts. Decide whether these are in scope for the same variants.

## D. Migrations and gates

13. **The 0086 grant patch is applied in the working tree but not committed.** `docs/audits/2026-12/MIGRATION_0086_GRANT_PROBE_REVIEW_2026-12-11.md` says the working tree was reverted, but `git status` shows the two grant lines in `0086`. The working-tree file is byte-identical to `0086_grant_fix.patch`. Decide: accept option A (commit the patch and regenerate the Windows manifest), or revert it. Until you decide, the Windows manifest check fails on the working tree and passes on `HEAD`.
14. **On a real Postgres rebuild, `0086` fails at `HEAD`** (`permission denied for table invoices`). `check:pglite` passes, because PGlite runs with different privileges. `check:rebuild` is not in the 18-step CI list, so CI does not catch this. Decide whether the 0086 fix (item 13) must land before the disposable rehearsal.
15. **0092's Law 6 price probe is skipped on a rebuild** (no UPDATE grant on `products`). Decide: keep the documented skip, or state the grant in 0092. This is a Law 6 file, so the choice is yours.
16. **Accept the storage-bootstrap gate change** in `74873917` (`scripts/check-rebuild.mjs`, copies the `storage` schema, asserts its tables). It changes a verification script, not a migration.
17. **Permissions observation (not a fix):** `0093` grants `UPDATE` on all public tables to `anon` and `authenticated`, and `EXECUTE` on all public functions to `anon`, `authenticated` and `service_role`, then withholds some. RLS is the only guard on those grants. Live may differ, and I have not checked live. Decide whether this needs a `PERMISSIONS.md` review.
18. **Accept the regenerated Windows manifest** (284 files, `c25738d0`). I changed the count from 280 to 284 in three scripts and the test, on your earlier instruction. The manifest was reviewed as a gate, so it needs a reviewer's acceptance.

## E. Playwright (40 skipped)

19. **The 40 skipped tests cannot be run here safely.** Seven specs skip unless `BABIN_E2E_DISPOSABLE=1` on a GitHub-hosted Linux runner with a synthetic local API, and `auth.spec` needs staging credentials that are not configured. The Playwright config also points the app at hosted staging, so running it writes `sign_in_events` rows. The earlier "12 passed" run used that staging backend. Decide: wire a disposable CI run, or approve a dedicated synthetic staging test account.

## F. Push and merge (you run these)

20. **Push is yours.** `AGENTS.md`: Claude never pushes, Babin merges locally. Commands are in the reply, not run.

## Owner commands (not run by the lane)

```powershell
# Item 3: SMART counters (elevated)
Get-PhysicalDisk | Get-StorageReliabilityCounter | Select-Object DeviceId,PowerOnHours,ReadErrorsTotal,WriteErrorsTotal,Wear,Temperature

# Item 8: drop the two scratch databases (only if you choose to)
docker exec supabase_db_babin-rentals-os psql -U postgres -c "drop database rebuild_check_9436"
docker exec supabase_db_babin-rentals-os psql -U postgres -c "drop database rebuild_check_24404"

# Item 18 / push after your decisions (from the main checkout)
git push origin verify/pr581-reconcile-20261210
```
