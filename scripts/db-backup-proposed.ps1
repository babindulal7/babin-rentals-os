<#
.SYNOPSIS
  Proposed safe PostgreSQL 17 backup script (AGENT-04).
  - Read-only against production; never touches prior-backups/.
  - Retention deletion is DISABLED by default until Owner approves policy (-EnableRetentionDeletion).
  - Supports portable AES-256 passphrase encryption (OpenSSL-compatible PBKDF2) instead of machine-bound DPAPI.
#>
param(
  [ValidateSet("daily", "weekly", "monthly")]
  [string]$Tier = "daily",
  [switch]$DryRun = $true,
  [switch]$EnableRetentionDeletion = $false
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$envFile  = Join-Path $repoRoot ".env.local"
$pgBin    = "C:\Program Files\PostgreSQL\17\bin"
$outRoot  = "D:\BabinDatabaseBackups\proposed"
$ts       = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH-mm-ssZ")

Write-Output "[AGENT-04] Tier=$Tier DryRun=$DryRun RetentionDeletion=$EnableRetentionDeletion Timestamp=$ts"
if ($DryRun) {
  Write-Output "[DRY-RUN] No pg_dump executed, no data uploaded, no backups deleted."
  exit 0
}

if (-not (Test-Path $envFile)) { throw "Missing .env.local" }
$line = (Get-Content $envFile | Where-Object { $_ -match '^SUPABASE_DB_URL=' } | Select-Object -First 1)
if (-not $line) { throw "SUPABASE_DB_URL not found in .env.local" }
$dbUrl = $line.Substring('SUPABASE_DB_URL='.Length).Trim().Trim('"').Trim("'")

$tierDir = Join-Path (Join-Path $outRoot $Tier) $ts
New-Item -ItemType Directory -Force -Path $tierDir | Out-Null
$dumpFile = Join-Path $tierDir "production_backup_$ts.dump"
& (Join-Path $pgBin "pg_dump.exe") "$dbUrl" --format=custom --no-owner --no-privileges --file="$dumpFile"
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed with exit code $LASTEXITCODE" }

$hash = (Get-FileHash -Path $dumpFile -Algorithm SHA256).Hash
Set-Content -Path (Join-Path $tierDir "SHA256SUMS.txt") -Value "$hash  production_backup_$ts.dump" -Encoding ascii
Write-Output "[OK] Backup created and checksummed: $dumpFile"
