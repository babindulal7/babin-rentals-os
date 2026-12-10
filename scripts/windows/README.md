# Windows disposable PostgreSQL acceptance lane

Manual-only. Nothing here starts by itself.

- Workflow: `.github/workflows/windows-disposable-postgres.yml` — `workflow_dispatch` only, self-hosted Windows x64, one job, `concurrency` group `windows-disposable-postgres`. Keep it manual until an independent review approves activation.
- Canonical lane: `scripts/windows/lane.mjs` — the ONE ordered gate table and adapter contract. Draft PR #581's inert contracts (`scripts/windows-disposable-*.mjs`) and this branch's guards are both carried here, so neither side can lower a gate. `node scripts/windows/lane.mjs gates` prints the table.
- Offline tests: `scripts/windows/offline-tests.mjs` — the ONE test list both workflows call, so the suites cannot drift. The read-only readiness and offline contracts workflows are manual-only for the same reason.
- Inert config draft: `docs/runbooks/windows-disposable-config.review.toml` — review only. Do not copy it into `supabase/config.toml` and do not start a stack from it. See the TOML review in `docs/runbooks/WINDOWS_DISPOSABLE_REHEARSAL_REVIEW.md`.
- Superseded as wired paths (kept as reviewed evidence): `scripts/windows-disposable-host-lock.mjs` (the canonical lock now carries token ownership), `scripts/windows-disposable-engine-probe.mjs` (the `docker.engine` gate carries it), `scripts/windows-disposable-live-readiness.mjs` (the canonical gate table carries the read-only inventory). See `SUPERSEDED_MODULES` in `lane.mjs`.
- Preflight: `scripts/windows/preflight.ps1` — read-only storage, tool and Docker facts, written to `D:\BabinQA\artifacts\windows-preflight.json`. `-Manual` skips the runner-identity gate for a read-only check on the owner's machine; every other gate still applies.
- Guards: `scripts/windows/disposable-guards.mjs` — runner identity, approved Docker named pipe, foreign environment overrides, fixed C:/D: free-space gates, Docker **data** disk location, locked CLI version, loopback-only `supabase/config.toml`, loopback-only `supabase status`, residual resources.
- Storage facts: `scripts/windows/storage-inspect.mjs` — read-only. It resolves the `wsl\disk` junction itself and separates the Docker data disk (`docker_data.vhdx`) from the docker-desktop VM operating-system disk (`wsl\main\ext4.vhdx`, which normally stays on C:). `Get-ChildItem -Recurse` does not follow that junction, so the preflight asks this module instead. When the junction target cannot be read, `data_dir_error` names the OS error code, so a drive that drops out (`EIO`) is not reported as a mistyped location (`ENOENT`).
- Migration target: `scripts/local-migration-target-guard.mjs` — refuses a remote flag, refuses any apply script that can leave the local `supabase_db_*` container, and accepts only one database container for this project.
- Host ownership: `scripts/windows/host-lock.mjs` — atomic lock directory; a stale lock is never deleted automatically.
- Snapshots: `scripts/windows/docker-snapshot.mjs` — container, network and volume identities labelled `com.docker.compose.project=babin-rentals-os`. No prune, no delete of unknown resources.
- Database container: `scripts/windows/db-container.mjs` — prints the one running `supabase_db_babin-rentals-os` container, or exits non-zero. The workflow never hardcodes the container name.
- CLI: every step runs the repository-local CLI through Node (`node node_modules/supabase/dist/supabase.js`). A bare `supabase` is a `.cmd` shim on Windows and `execFileSync` cannot start it without a shell.

## Gates that never move

| Gate | Value |
| --- | --- |
| C: free space | 10 GiB |
| D: free space | 20 GiB |
| Docker endpoint | `npipe:////./pipe/dockerDesktopLinuxEngine` |
| Docker data disk | `docker_data.vhdx` must be on `D:`; the VM OS disk (`wsl\main\ext4.vhdx`) may stay on `C:` |
| Supabase CLI | the exact version in `package-lock.json` |
| Local API / DB | `127.0.0.1:54321` / `127.0.0.1:54322` |
| Anonymous views | `public_catalogue_v`, `public_product_family_options_v` only |

The lane stops on the first failing gate. It never lowers a gate, never links a hosted project, never runs `db push`, and never claims acceptance from offline CI.

## Tests

```powershell
node scripts/windows/offline-tests.mjs
node scripts/local-migration-target-guard.mjs --check --project babin-rentals-os
node scripts/windows/disposable-guards.mjs config --file supabase/config.toml --project babin-rentals-os
node scripts/windows/storage-inspect.mjs --json
```

All of these run without Docker, Supabase or a network request.

## Status

Inert until an independent review approves activation. Measured on this machine on 10 Dec 2026 with `scripts/windows/preflight.ps1 -Manual` (last re-measured 18:26 NST):

1. **C: free space 16.54–19.15 GiB** — above the 10 GiB gate. This blocker is gone.
2. **Docker data disk exists but is not reachable all the time.** `%LOCALAPPDATA%\Docker\wsl\disk` is a junction to `D:\DockerDesktop\disk`, which now holds `docker_data.vhdx` (1.5 GB, written 12:09). Repeated read-only samples of the same path answered `target_exists: true` 5 times and `false` twice within one minute, so the junction target intermittently disappears. Docker Desktop still cannot start (`Error response from daemon: Docker Desktop is unable to start`).
3. **D: reports `Healthy` to `Get-Volume` but keeps logging errors.** It is a Samsung T5 USB SSD in exFAT. `chkdsk D:` exits 3 and finds problems, and the Windows system log still records `disk` event 51 on that device (`\Device\Harddisk1\DR4`) every few minutes, last at 18:23. A volume that claims `Healthy` while it drops out is not a valid home for Docker data.

An earlier version of the VHDX gate reported `wsl\main\ext4.vhdx` on C: as a blocker. That file is the docker-desktop VM operating-system disk, not the data disk; it is now allowed to stay on C: and the gate checks `docker_data.vhdx` instead.

Nothing was started, stopped, moved or deleted by the preflight.
