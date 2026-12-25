# AGENT-06 — Failure Injection Results

- **Date:** December 25, 2026
- **Candidate SHA:** `749ff694a7f07ae1ea85c37be5a98a7b6a1099a9` (`rc24/backup-integration-fix`)
- **Command:** `npm run test:backup` (**29/29 PASS**)

---

## Isolated Scenario Matrix (Task 4)

| # | Failure Scenario | Expected Behavior | Observed Result | Status |
|---|---|---|---|---|
| 1 | **Wrong recovery key** | `unwrapDekWithRecoveryKey`, `decryptLegacyBabinAead1`, & storage restore throw auth error | Rejected with GCM authentication error (DB & Storage) | **PASS** |
| 2 | **Corrupted encrypted artifact** | Bit-flip in ciphertext fails `authTag` check | `decryptFileAEAD` threw GCM authentication error | **PASS** |
| 3 | **Incorrect checksum** | `isVerifiedBackupSet` & `verifyRemoteArtifacts` reject mismatched SHA-256 | Returned `verified: false` / threw checksum mismatch | **PASS** |
| 4 | **Interrupted upload** | Truncated/missing remote artifact fails `verifyRemoteArtifacts` | Threw `checksum mismatch` on truncated remote `.enc` | **PASS** |
| 5 | **Network failure** | Simulated download drop (`ECONNRESET`) aborts verification; `upload_verified` stays `false` | Threw `ECONNRESET` and aborted | **PASS** |
| 6 | **Insufficient disk space** | `db-backup-auto.ps1` aborts before dump and emits failure alert | Guard verified (`Insufficient disk space` + `-SimulateFailure` alert JSON) | **PASS** |
| 7 | **Concurrent backup execution** | Second `acquireAtomicLock` fails atomically (`EEXIST` / `FileMode.CreateNew`) | First returned `acquired: true`, second returned `acquired: false` | **PASS** |
| 8 | **Stale lock** | Dead PID + >2h age recovered atomically; active lock not stolen | Dead PID `99999999` + 3h mtime recovered (`recoveredStale: true`) | **PASS** |
| 9 | **Process crash** | Incomplete staging/missing completion marker never certified | `isVerifiedBackupSet` returned `verified: false`; `check-dump` rejected truncated dump | **PASS** |
| 10 | **Missing manifest** | Directory without `manifest.json` rejected by retention & verification | `isVerifiedBackupSet` returned `verified: false` | **PASS** |
| 11 | **Incomplete backup set** | `manifest.json` with `status: IN_PROGRESS` rejected | `isVerifiedBackupSet` returned `verified: false` | **PASS** |
| 12 | **Unauthorized retention deletion** | `$EnableRetentionDeletion = $false` enforced; incomplete sets skipped | Verified in `db-backup-auto.ps1` and `backup-hardening.test.mjs` | **PASS** |
| 13 | **Live scheduled remote upload auth failure** | Scheduled `gdrive` upload without credentials fails closed and writes alert JSON | Observed at `12:00:04 NPT`: exited `1` (`no credentials found`) and wrote `failure_regular_2026-12-25T06-15-04Z.json` | **PASS (Detection)** |
