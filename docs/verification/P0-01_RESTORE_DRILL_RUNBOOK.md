# Babin Rentals OS — Isolated backup restore drill

Use the owner-approved backup and its independently recorded SHA-256. The repository's dated backups and synthetic fixtures do not establish that a current production backup is available or restorable.

## Prepare the sandbox

- Prepare a disposable local PostgreSQL cluster bound to 127.0.0.1. Identify its explicit port and use the same PostgreSQL major version as the approved restore plan.
- Copy the approved dump to owner-controlled private storage. Verify its custody and recorded digest before giving the local restore operator access.
- Run the repository dump validator against the private copy. Keep the report outside the repository and all synced or public locations unless separate authorization covers the data.
- Choose a new database name beginning with babin_restore_sandbox. The runner rejects an existing target.

## Run the drill

Open PowerShell in the repository root and supply the actual sandbox name and port. The password prompt is masked.

```powershell
npm run check:dump -- $privateBackupPath
$restore = @{
    BackupFile = $privateBackupPath
    ExpectedSha256 = $recordedSha256
    TargetDatabase = 'babin_restore_sandbox_review'
    PgPort = $disposablePort
    ReportFile = $privateReportPath
}
.\scripts\restore-sandbox-drill.ps1 @restore
```


The runner checks the SHA-256 and dump structure before creating the sandbox. It stops on the first SQL error, and independently checks the required tables and finance aggregates on that same local target. A successful run saves a private observations report at the explicit report path. Preserve failed sandbox evidence until the owner decides its disposal.

## Close the acceptance gate

Compare the restored row counts and finance observations with the snapshot taken when the backup was created. Verify payment reversals and the separation of refundable deposits from rental revenue using the approved reconciliation procedure. Confirm off-device storage and capture the owner sign-off. Record only the approved sanitized receipt in PROGRESS. A synthetic or successful script run alone does not close T1-01 or authorize a release.
