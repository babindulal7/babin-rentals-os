# RC-10 CI Verification

| Check | Result | Evidence |
|---|---|---|
| Mac Standard CI (`ci.yml`) | **PASS** | Run `50787494281` on `8ab4cab7b` — https://github.com/babindulal7/babin-rentals-os/actions/runs/50787494281 |
| Windows smoke (`mac-pr-verification.yml`) | Dispatched on `910d5c150` | Run `50792433315` — https://github.com/babindulal7/babin-rentals-os/actions/runs/50792433315 |
| Windows PG17 (`windows-pg17-concurrency.yml`) | Running on `8ab4cab7b` | Run `50787507771` — https://github.com/babindulal7/babin-rentals-os/actions/runs/50787507771 |
| Local `npm run gates` (`0ef98ad83`) | **PASS** (18/18) | 9,220/9,220 unit, 328/328 PGlite, 130/130 lifecycle |
| Migration rollback verifier (`8ab4cab7b`) | **PASS** (6/6) | `0298`, `0300`, `0301`, `0315`, `0316`, `0319` |
