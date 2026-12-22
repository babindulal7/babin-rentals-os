# scripts/restore-sandbox-drill.ps1
#
# Babin Rentals OS — P0-01 Disaster Recovery Restore Drill Runner (Owner Only)
# Runs the physical dump restoration into an isolated local sandbox database
# and verifies schema tables, row counts, and accounting invariants.

param (
    [string]$BackupFile = "backups\production_backup_2026-11-07T10-48-06-238Z.sql",
    [string]$TargetDatabase = "babin_restore_sandbox",
    [string]$PgUser = "postgres",
    [string]$PgHost = "localhost",
    [string]$PgPort = "5432"
)

$ErrorActionPreference = 'Stop'

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Babin Rentals OS — P0-01 Disaster Recovery Restore Drill" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Ensure standard PostgreSQL bin paths are available in PATH
foreach ($ver in @('17', '18', '16', '15')) {
    $pgBin = "C:\Program Files\PostgreSQL\$ver\bin"
    if ((Test-Path $pgBin) -and ($env:PATH -notlike "*$pgBin*")) {
        $env:PATH = "$pgBin;$env:PATH"
    }
}

if (-not (Get-Command psql.exe -ErrorAction SilentlyContinue)) {
    Write-Error "PostgreSQL client tools (psql, createdb, dropdb) not found in PATH or C:\Program Files\PostgreSQL."
    exit 1
}

# 2. Locate backup file
$resolvedBackup = Resolve-Path $BackupFile -ErrorAction SilentlyContinue
if (-not $resolvedBackup) {
    Write-Error "Backup file not found at: $BackupFile"
    exit 1
}
Write-Host "[1/3] Located backup file: $resolvedBackup" -ForegroundColor Green

# 3. Securely obtain local database password if not in environment
if (-not $env:PGPASSWORD) {
    $secure = Read-Host -AsSecureString "Enter local PostgreSQL '$PgUser' password (masked)"
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

try {
    # 4-6. Create the sandbox, restore and verify. Node runs the PostgreSQL tools because
    # Windows PowerShell treats their harmless notices on stderr as terminating errors.
    Write-Host "[2/3] Restoring into '$TargetDatabase' and checking it (this can take a minute)..." -ForegroundColor Yellow
    $env:PGHOST = $PgHost; $env:PGPORT = $PgPort; $env:PGUSER = $PgUser
    & node (Join-Path $PSScriptRoot "restore-sandbox-drill.mjs") $resolvedBackup.Path $TargetDatabase
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[3/3] DRILL FAILED. See the errors above." -ForegroundColor Red
        exit 1
    }
    Write-Host "[3/3] DRILL PASSED. Evidence is in docs/verification/." -ForegroundColor Green
}
finally {
    # Always wipe password from environment (Rule N-8)
    $env:PGPASSWORD = $null
}
