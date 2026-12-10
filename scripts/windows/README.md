# Windows disposable PostgreSQL acceptance lane

Manual-only. Nothing here starts by itself.

- Workflow: `.github/workflows/windows-disposable-postgres.yml` — `workflow_dispatch` only, self-hosted Windows x64, one job, `concurrency` group `windows-disposable-postgres`. Keep it manual until an independent review approves activation.
- Preflight: `scripts/windows/preflight.ps1` — read-only storage, tool and Docker facts, written to `D:\BabinQA\artifacts\windows-preflight.json`. `-Manual` skips the runner-identity gate for a read-only check on the owner's machine; every other gate still applies.
- Guards: `scripts/windows/disposable-guards.mjs` — runner identity, approved Docker named pipe, foreign environment overrides, fixed C:/D: free-space gates, VHDX location, locked CLI version, loopback-only `supabase/config.toml`, loopback-only `supabase status`, residual resources.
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
| Docker data VHDX | must be on `D:` |
| Supabase CLI | the exact version in `package-lock.json` |
| Local API / DB | `127.0.0.1:54321` / `127.0.0.1:54322` |
| Anonymous views | `public_catalogue_v`, `public_product_family_options_v` only |

The lane stops on the first failing gate. It never lowers a gate, never links a hosted project, never runs `db push`, and never claims acceptance from offline CI.

## Tests

```powershell
node --test scripts/windows/disposable-guards.test.mjs scripts/windows/host-lock.test.mjs scripts/local-migration-target-guard.test.mjs scripts/local-api-guard.test.mjs
node scripts/local-migration-target-guard.mjs --check --project babin-rentals-os
node scripts/windows/disposable-guards.mjs config --file supabase/config.toml --project babin-rentals-os
```

All of these run without Docker, Supabase or a network request.

## Status

Inert until an independent review approves activation. Two measured blockers on this machine, from `scripts/windows/preflight.ps1 -Manual` on 10 Dec 2026 (09:39 UTC):

1. **C: free space 0.76 GiB** — below the 10 GiB gate. Activation stops.
2. **Docker data VHDX on C:** — `C:\Users\use\AppData\Local\Docker\wsl\main\ext4.vhdx`. The brief (§2) requires the disk-image location on `D:` and explicit owner approval before any move. D: has 120.03 GiB free, so the volume is not the problem.

Nothing was started, stopped, moved or deleted by the preflight.
