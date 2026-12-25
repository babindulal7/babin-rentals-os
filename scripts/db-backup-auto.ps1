<#
.SYNOPSIS
  Automated PostgreSQL 17 production backup script for Babin Rentals OS (DB-READINESS-01).
  - Read-only against production (sxguwvgoserhdolewibb).
  - Prevents overlapping runs with stale-lock recovery.
  - Checks disk space on D: and C: before starting.
  - Exports custom dump, plain SQL dump, and roles-only SQL.
  - Generates SHA-256 checksums and AES-256 + DPAPI encrypted copies.
  - Mirrors encrypted artifacts to independent secondary storage on C:.
  - Applies safe tier-based retention (never touches prior-backups/).
#>
param(
  [ValidateSet("regular", "daily", "weekly", "monthly")]
  [string]$Tier = "regular",
  [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot     = "c:\Users\use\Desktop\babin-rentals-os"
$envFile      = Join-Path $repoRoot ".env.local"
$pgBin        = "C:\Program Files\PostgreSQL\17\bin"
$primaryRoot  = "D:\BabinDatabaseBackups\production"
$secondaryRoot = "C:\Users\use\db-dumps-preserve-20261225\BabinDatabaseBackups\production"
$logDir       = "D:\BabinDatabaseBackups\logs"
$lockFile     = Join-Path $primaryRoot ".backup.lock"

New-Item -ItemType Directory -Force -Path $primaryRoot, $secondaryRoot, $logDir | Out-Null
$ts = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH-mm-ssZ")
$logFile = Join-Path $logDir "backup_${Tier}_${ts}.log"

function Write-Log([string]$msg) {
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') [$Tier] $msg"
  Add-Content -Path $logFile -Value $line
  Write-Output $line
}

# 1. Prevent overlapping jobs with stale-lock auto-recovery (>2h)
if (Test-Path $lockFile) {
  $lockAgeHours = ((Get-Date) - (Get-Item $lockFile).LastWriteTime).TotalHours
  if ($lockAgeHours -lt 2) {
    Write-Log "ABORT: Another backup job is active (lock age: $([math]::Round($lockAgeHours,2))h)."
    exit 2
  }
  Write-Log "WARN: Stale lock detected ($([math]::Round($lockAgeHours,2))h). Auto-recovering."
  Remove-Item -Path $lockFile -Force
}
Set-Content -Path $lockFile -Value "PID=$PID;TS=$ts;TIER=$Tier"

try {
  # 2. Disk-space monitoring (require >= 5 GB free on D: and C:)
  foreach ($drv in @("D", "C")) {
    $freeGB = [math]::Round((Get-PSDrive -Name $drv).Free / 1GB, 2)
    Write-Log "Disk ${drv}: free = ${freeGB} GB"
    if ($freeGB -lt 5) {
      throw "Insufficient disk space on ${drv}: (${freeGB} GB free < 5 GB threshold)."
    }
  }

  # 3. Read SUPABASE_DB_URL securely (never logged)
  if (-not (Test-Path $envFile)) { throw "Missing .env.local at $envFile" }
  $line = (Get-Content $envFile | Where-Object { $_ -match '^SUPABASE_DB_URL=' } | Select-Object -First 1)
  if (-not $line) { throw "SUPABASE_DB_URL not found in .env.local" }
  $dbUrl = $line.Substring('SUPABASE_DB_URL='.Length).Trim().Trim('"').Trim("'")

  $primaryDir   = Join-Path (Join-Path $primaryRoot $Tier) $ts
  $secondaryDir = Join-Path (Join-Path $secondaryRoot $Tier) $ts
  if ($DryRun) {
    Write-Log "DRY-RUN: Would create $primaryDir and $secondaryDir and run pg_dump."
    exit 0
  }
  New-Item -ItemType Directory -Force -Path $primaryDir, $secondaryDir | Out-Null

  $dumpCustom = Join-Path $primaryDir "production_backup_$ts.dump"
  $dumpSql    = Join-Path $primaryDir "production_backup_$ts.sql"
  $rolesSql   = Join-Path $primaryDir "production_roles_$ts.sql"

  # 4. Run pg_dump (custom + plain) and pg_dumpall --roles-only
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  & (Join-Path $pgBin "pg_dump.exe") "$dbUrl" --format=custom --no-owner --no-privileges --file="$dumpCustom" 2>> $logFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump (custom) failed with exit code $LASTEXITCODE" }

  & (Join-Path $pgBin "pg_dump.exe") "$dbUrl" --format=plain --no-owner --no-privileges --file="$dumpSql" 2>> $logFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump (plain) failed with exit code $LASTEXITCODE" }

  & (Join-Path $pgBin "pg_dumpall.exe") --dbname="$dbUrl" --roles-only --file="$rolesSql" 2>> $logFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dumpall (--roles-only) failed with exit code $LASTEXITCODE" }
  $sw.Stop()
  Write-Log "Backup completed in $([math]::Round($sw.Elapsed.TotalSeconds, 2))s."

  # 5. Encrypt with AES-256 + Windows DPAPI-protected key & generate SHA-256 checksums
  Add-Type -AssemblyName System.Security
  $aesKey = New-Object byte[] 32
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($aesKey)
  $protectedKey = [System.Security.Cryptography.ProtectedData]::Protect($aesKey, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
  $keyFile = Join-Path $primaryDir "backup_key_$ts.dpapi"
  [System.IO.File]::WriteAllBytes($keyFile, $protectedKey)
  Copy-Item -Path $keyFile -Destination $secondaryDir -Force

  $checksumLines = @()
  foreach ($src in @($dumpCustom, $dumpSql, $rolesSql)) {
    $name = Split-Path $src -Leaf
    $h = (Get-FileHash -Path $src -Algorithm SHA256).Hash
    $checksumLines += "$h  $name"

    $dst = "$src.enc"
    $aes = [System.Security.Cryptography.Aes]::Create()
    $aes.Key = $aesKey
    $aes.GenerateIV()
    $fsOut = [System.IO.File]::Create($dst)
    $fsOut.Write($aes.IV, 0, $aes.IV.Length)
    $cs = New-Object System.Security.Cryptography.CryptoStream($fsOut, $aes.CreateEncryptor(), [System.Security.Cryptography.CryptoStreamMode]::Write)
    $fsIn = [System.IO.File]::OpenRead($src)
    $fsIn.CopyTo($cs)
    $fsIn.Dispose(); $cs.Dispose(); $fsOut.Dispose(); $aes.Dispose()

    $hEnc = (Get-FileHash -Path $dst -Algorithm SHA256).Hash
    $checksumLines += "$hEnc  $name.enc"
    Copy-Item -Path $dst -Destination $secondaryDir -Force
  }

  $sumFile = Join-Path $primaryDir "SHA256SUMS.txt"
  Set-Content -Path $sumFile -Value ($checksumLines -join "`r`n") -Encoding ascii
  Copy-Item -Path $sumFile -Destination $secondaryDir -Force
  Write-Log "Encrypted and mirrored to $secondaryDir."

  # 6. Safe retention cleanup (only inside $Tier subfolder, never prior-backups)
  $retentionDays = switch ($Tier) {
    "regular" { 7 }
    "daily"   { 30 }
    "weekly"  { 84 }
    "monthly" { 365 }
  }
  $cutoff = (Get-Date).AddDays(-$retentionDays)
  foreach ($root in @($primaryRoot, $secondaryRoot)) {
    $tierPath = Join-Path $root $Tier
    if (Test-Path $tierPath) {
      Get-ChildItem -Path $tierPath -Directory | Where-Object { $_.LastWriteTime -lt $cutoff } | ForEach-Object {
        Write-Log "Retention cleanup ($retentionDays d): removing $($_.FullName)"
        Remove-Item -Path $_.FullName -Recurse -Force
      }
    }
  }
  Write-Log "SUCCESS: Tier=$Tier Timestamp=$ts"
} catch {
  Write-Log "ERROR: $($_.Exception.Message)"
  throw
} finally {
  if (Test-Path $lockFile) { Remove-Item -Path $lockFile -Force }
}
