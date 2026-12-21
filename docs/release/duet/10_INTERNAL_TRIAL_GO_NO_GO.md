# Internal trial go / no-go

Agent A's verdict, 21 Dec 2026: **NOT READY.** Agent B has not signed off, and these gates are still open:

| Gate (plan §14) | State |
|---|---|
| One consolidated candidate | **Done:** `claude/duet-a-release-20261221` (not a PR; Babin decides how it lands) |
| No unresolved P0 defects | None known to Agent A. Agent B's list has no P0 open. |
| Local verification gates | **Pass**, 18/18 (`08_TEST_EVIDENCE.md`) |
| PostgreSQL 17 rehearsal | **Pass** on 17.12 with synthetic data (`05`) |
| Security review | Pass for PGlite roles and storage policies; session expiry not tested (`03`) |
| Financial verification | Pass in PGlite (`04`) |
| Backup and recovery proven | Drill passes on synthetic data; **encryption and Storage copies missing** (D-9) |
| Browser acceptance | **Not run** — needs the owner's runner |
| Booqable reconciliation prepared | Template and outline only; **dry-run tools gone from main** (D-10); real data not accessible here |
| Owner decisions identified | Yes. D-1 to D-8 answered (D-2, D-5, D-7, D-8 on 21 Dec, "Yes to all four"); D-9 (backup encryption and Storage copies) and D-10 (Booqable dry-run scripts) open (`09_OWNER_DECISIONS.md`) |
| Independent reviewer sign-off | **Pending** (Agent B) |
| Final owner approval | Not requested yet |

## Before the trial (in order)

1. Babin answers D-6 (0302 with 0327, or split) — it changes the apply list.
2. Merge the candidate (Babin), CI on main.
3. Staging: backup, apply the list in `02_DATABASE_MIGRATION_AUDIT.md` §5 one file at a time, postflight checks.
4. Browser acceptance per role on staging (owner's runner).
5. Live: backup, 0293, 0294, 0296, 0297, 0303 first (0303 before any app deploy), then the rest; postflight.
