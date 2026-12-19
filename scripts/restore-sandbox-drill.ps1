# scripts/restore-sandbox-drill.ps1
#
# Babin Rentals OS — P0-01 disaster-recovery restore drill (owner only)
#
# Restores a verified dump into an isolated local sandbox database, then verifies it.
#
# 14 Dec 2026 (issue #546 / DS-03): the previous version printed
# "✓ Dump restoration completed" without checking psql's exit code, and the verifier it called
# printed a fixed PASS. This version:
#   - stops on a non-zero psql exit code before anything is verified;
#   - computes the dump SHA-256 and writes a restore receipt that binds dump → target → time;
#   - passes the receipt to scripts/restore-sandbox-drill.mjs, which refuses to certify a restore
#     it cannot see;
#   - prints CERTIFIED only when the verifier exits 0.

param (
    [string]$BackupFile = "backups\production_backup_2026-11-07T10-48-06-238Z.sql",
    [string]$TargetDatabase = "babin_restore_sandbox",
    [string]$PgUser = "postgres",
    [string]$PgHost = "localhost",
    [string]$PgPort = "5432"
)

$ErrorActionPreference = 'Stop'

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Babin Rentals OS — P0-01 restore drill" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. PostgreSQL client tools
foreach ($ver in @('17', '18', '16', '15')) {
    $pgBin = "C:\Program Files\PostgreSQL\$ver\bin"
    if ((Test-Path $pgBin) -and ($env:PATH -notlike "*$pgBin*")) {
        $env:PATH = "$pgBin;$env:PATH"
    }
}
if (-not (Get-Command psql.exe -ErrorAction SilentlyContinue)) {
    Write-Error "PostgreSQL client tools (psql, createdb) not found in PATH or C:\Program Files\PostgreSQL."
    exit 1
}

# 2. Backup file
$resolvedBackup = Resolve-Path $BackupFile -ErrorAction SilentlyContinue
if (-not $resolvedBackup) {
    Write-Error "Backup file not found at: $BackupFile"
    exit 1
}
Write-Host "[1/6] Located backup file: $resolvedBackup" -ForegroundColor Green

# 3. Local database password (never logged, never written to disk)
if (-not $env:PGPASSWORD) {
    $secure = Read-Host -AsSecureString "Enter local PostgreSQL '$PgUser' password (masked)"
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

try {
    # 4. Fresh sandbox database
    Write-Host "[2/6] Preparing clean isolated sandbox database: $TargetDatabase..." -ForegroundColor Yellow
    & dropdb.exe -h $PgHost -p $PgPort -U $PgUser --if-exists $TargetDatabase 2>$null
    & createdb.exe -h $PgHost -p $PgPort -U $PgUser $TargetDatabase
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to create sandbox database '$TargetDatabase'."
        exit 1
    }

    # 5. Restore, and STOP if psql failed. A restore that errored is not a restore.
    Write-Host "[3/6] Restoring backup dump into sandbox (this takes ~15-30s)..." -ForegroundColor Yellow
    & psql.exe -h $PgHost -p $PgPort -U $PgUser -d $TargetDatabase -f $resolvedBackup -q -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) {
        Write-Error "psql exited $LASTEXITCODE. The dump did not restore; nothing will be certified."
        exit 1
    }
    Write-Host "[4/6] Dump restored (psql exit 0)." -ForegroundColor Green

    # 6. Write the restore receipt: dump SHA-256 + target + time. The verifier refuses to certify
    #    without it, so a verify run can never be mistaken for a restore that did not happen.
    $sha = (Get-FileHash -Algorithm SHA256 -Path $resolvedBackup).Hash.ToLower()
    $receiptPath = Join-Path $PSScriptRoot "..\backups\restore-receipt-$TargetDatabase.json"
    $receipt = [ordered]@{
        restored_at     = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
        target_database = $TargetDatabase
        dump_sha256     = $sha
        dump_file       = (Split-Path $resolvedBackup -Leaf)
        restored_by     = "$env:USERNAME@$env:COMPUTERNAME"
        psql_host       = $PgHost
        psql_port       = $PgPort
    }
    $receipt | ConvertTo-Json | Set-Content -Path $receiptPath -Encoding utf8
    Write-Host "[5/6] Restore receipt written: $receiptPath" -ForegroundColor Green

    # 7. Verify. The report's verdict is derived from measurements, never hardcoded.
    #    Evidence is written beside the dump (git-ignored `backups/`), never into docs/.
    $stamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH-mm-ssZ")
    $evidencePath = Join-Path $PSScriptRoot "..\backups\restore-drill-evidence-$stamp.md"
    Write-Host "[6/6] Verifying restored sandbox and writing evidence..." -ForegroundColor Yellow
    & node (Join-Path $PSScriptRoot "restore-sandbox-drill.mjs") $resolvedBackup --restored-into $TargetDatabase --restore-receipt $receiptPath --out $evidencePath
    if ($LASTEXITCODE -eq 0) {
        Write-Host ""
        Write-Host "==========================================================" -ForegroundColor Green
        Write-Host " Restore drill PASSED (measured)." -ForegroundColor Green
        Write-Host " Evidence: $evidencePath" -ForegroundColor Green
        Write-Host "==========================================================" -ForegroundColor Green
    } else {
        Write-Error "Restore drill FAILED. Read the verdict reasons above; nothing is certified."
        exit 1
    }
}
finally {
    $env:PGPASSWORD = $null
}
