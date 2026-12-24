# RC-09 CI Results

**Target SHA:** `8ab4cab7b5f01393c729f4ab90045ccf39f634f8` (`integrate/release-rc-20261221`)

| Workflow | Run ID | Runner / OS | Status | Conclusion | URL |
|---|---|---|---|---|---|
| `CI` (`ci.yml`) | `50787494281` | `BABIN-MAC-01/02/03` (macOS ARM64) | `completed` | `success` (**PASS**) | https://github.com/babindulal7/babin-rentals-os/actions/runs/50787494281 |
| `Windows PR smoke` (`mac-pr-verification.yml`) | `50787501185` | `BABIN-WIN-01` (Windows X64) | `queued` | **INFRASTRUCTURE BLOCKED** (`BABIN-WIN-01` offline) | https://github.com/babindulal7/babin-rentals-os/actions/runs/50787501185 |
| `Windows · PG17 concurrency verification` (`windows-pg17-concurrency.yml`) | `50787507771` | `BABIN-WIN-01` (Windows X64) | `queued` | **INFRASTRUCTURE BLOCKED** (`BABIN-WIN-01` offline) | https://github.com/babindulal7/babin-rentals-os/actions/runs/50787507771 |

## Local Windows Environment
- Free disk on `C:`: 45.25 GB (`45,246,369,792` bytes)
- Docker Engine: `29.10.1`
- PostgreSQL: `17.12` (`C:\Program Files\PostgreSQL\17\bin\psql.exe`)
- Local `npm run gates` on `0ef98ad83`: **18/18 PASS** (19m27s).
