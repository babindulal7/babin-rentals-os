# AGENT-04 — Independent Mac Recovery (Task 3)

**Date:** December 25, 2026  
**Status:** **BLOCKED — MAC UNREACHABLE FROM WINDOWS HOST**

---

## 1. Connectivity Check

- Checked `%USERPROFILE%\.ssh\config` (`No ssh config`) and local host environment; no SSH target, Tailscale peer, or remote Mac endpoint is configured or reachable from this Windows session.
- Per Phase 5 rules, this task is explicitly marked **BLOCKED** (no fabricated PASS).

---

## 2. Mac Recovery Readiness (Prepared for Owner Execution on Mac)

All cross-platform artifacts are ready for execution on the Mac once the Owner runs them on macOS:
1. Install/verify PostgreSQL 17 and Node.js on macOS.
2. Download `production_backup_2026-12-25T03-00-06Z.dump.enc`, `production_roles_2026-12-25T03-00-06Z.sql.enc`, and `SHA256SUMS.txt` from Google Drive (`1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`).
3. Verify `shasum -a 256` matches `SHA256SUMS.txt`.
4. Decrypt using `BABIN_BACKUP_KEY="<from-owner-vault>" node scripts/backup-crypto.mjs decrypt ...` (zero DPAPI dependency).
5. Restore into isolated local PostgreSQL 17 on macOS, verify ownership/grants/RLS/data parity, and record end-to-end Mac recovery duration.
