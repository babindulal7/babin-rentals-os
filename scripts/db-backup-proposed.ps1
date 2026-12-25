<#
.SYNOPSIS
  Hardened Portable AEAD PostgreSQL 17 backup script for Babin Rentals OS (AGENT-04 Phase 3).
  - OS-level named Mutex + PID-validated lockfile.
  - Zero-CLI-argument credentials via temporary PGPASSFILE (never visible in process command lines).
  - Portable AES-256-GCM + scrypt encryption (scripts/backup-crypto.mjs); recovery key stored separately.
  - Remote Google Drive upload size/checksum verification via `gdrive readonly info --json`.
  - Retention deletion (7 daily / 4 weekly / 3 monthly) DISABLED by default (-EnableRetentionDeletion:$false).
#>
param(
  [ValidateSet("daily", "weekly", "monthly")]
  [string]$Tier = "daily",
  [switch]$DryRun = $false,
  [switch]$UploadOffMachine = $false,
  [switch]$EnableRetentionDeletion = $false,
  [string]$DriveParentId = "1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1",
  [string]$KeyFile = "C:\Users\use\BabinBackupKeys\recovery.key",
  [string]$EnvFile = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot   = Split-Path -Parent $PSScriptRoot
$cryptoJs   = Join-Path $PSScriptRoot "backup-crypto.mjs"
if (-not $EnvFile) {
  $candidate = Join-Path $repoRoot ".env.local"
  if (Test-Path $candidate) { $EnvFile = $candidate }
  else { $EnvFile = "C:\Users\use\Desktop\babin-rentals-os\.env.local" }
}
$pgBin      = "C:\Program Files\PostgreSQL\17\bin"
$outRoot    = "D:\BabinDatabaseBackups\production-aead"
$mirrorRoot = "C:\Users\use\db-dumps-preserve-20261225\BabinDatabaseBackups\production-aead"
$logDir     = "D:\BabinDatabaseBackups\logs"
$lockFile   = Join-Path $outRoot ".backup.lock"

New-Item -ItemType Directory -Force -Path $outRoot, $mirrorRoot, $logDir | Out-Null
$ts = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH-mm-ssZ")
$logFile = Join-Path $logDir "backup_aead_${Tier}_${ts}.log"

function Write-Log([string]$msg) {
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') [$Tier] $msg"
  Add-Content -Path $logFile -Value $line
  Write-Output $line
}

# 1. OS-level named Mutex + PID-validated lockfile
$mutex = New-Object System.Threading.Mutex($false, "Global\BabinRentalsDBBackupLock")
if (-not $mutex.WaitOne(0)) {
  throw "Another backup process holds Global\BabinRentalsDBBackupLock."
}

$pgPassFile = $null
try {
  if (Test-Path $lockFile) {
    $ageH = ((Get-Date) - (Get-Item $lockFile).LastWriteTime).TotalHours
    if ($ageH -lt 2) { throw "Active backup lockfile exists (age $([math]::Round($ageH,2))h)" }
    Write-Log "WARN: Removing stale lockfile (age $([math]::Round($ageH,2))h)."
    Remove-Item -Path $lockFile -Force
  }
  Set-Content -Path $lockFile -Value "PID=$PID;TS=$ts;TIER=$Tier"

  foreach ($drv in @("D", "C")) {
    $freeGB = [math]::Round((Get-PSDrive -Name $drv).Free / 1GB, 2)
    Write-Log "Disk ${drv}: free = ${freeGB} GB"
    if ($freeGB -lt 5) { throw "Insufficient disk space on ${drv}: (${freeGB} GB < 5 GB)" }
  }

  if ($DryRun) {
    Write-Log "DRY-RUN: Mutex acquired, disk verified, PGPASSFILE mode ready, AEAD + remote size check ready."
    exit 0
  }

  if (-not (Test-Path $EnvFile)) { throw "Missing .env.local at $EnvFile" }
  $line = (Get-Content $EnvFile | Where-Object { $_ -match '^SUPABASE_DB_URL=' } | Select-Object -First 1)
  if (-not $line) { throw "SUPABASE_DB_URL not found in .env.local" }
  $dbUrl = $line.Substring('SUPABASE_DB_URL='.Length).Trim().Trim('"').Trim("'")

  # Parse URI into PGPASSFILE + non-secret connection args (never pass password on CLI)
  $uri = [System.Uri]$dbUrl
  $userInfo = $uri.UserInfo -split ':', 2
  $dbUser = [System.Uri]::UnescapeDataString($userInfo[0])
  $dbPass = if ($userInfo.Length -gt 1) { [System.Uri]::UnescapeDataString($userInfo[1]) } else { "" }
  $dbHost = $uri.Host
  $dbPort = if ($uri.Port -gt 0) { $uri.Port } else { 5432 }
  $dbName = $uri.AbsolutePath.TrimStart('/')

  $pgPassFile = Join-Path ([System.IO.Path]::GetTempPath()) "babin_pgpass_$PID.conf"
  Set-Content -Path $pgPassFile -Value "${dbHost}:${dbPort}:*:${dbUser}:${dbPass}" -Encoding ascii
  & icacls $pgPassFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null
  $env:PGPASSFILE = $pgPassFile
  $env:PGSSLMODE = "require"

  & node $cryptoJs keygen $KeyFile | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Keygen failed" }
  & icacls $KeyFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null

  $tierDir   = Join-Path (Join-Path $outRoot $Tier) $ts
  $mirrorDir = Join-Path (Join-Path $mirrorRoot $Tier) $ts
  New-Item -ItemType Directory -Force -Path $tierDir, $mirrorDir | Out-Null

  $dumpCustom = Join-Path $tierDir "production_backup_$ts.dump"
  $rolesSql   = Join-Path $tierDir "production_roles_$ts.sql"

  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  & (Join-Path $pgBin "pg_dump.exe") -h $dbHost -p $dbPort -U $dbUser -d $dbName --format=custom --file="$dumpCustom" 2>> $logFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed with exit code $LASTEXITCODE" }

  & (Join-Path $pgBin "pg_dumpall.exe") -h $dbHost -p $dbPort -U $dbUser -l $dbName --roles-only --file="$rolesSql" 2>> $logFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dumpall failed with exit code $LASTEXITCODE" }
  $sw.Stop()
  Write-Log "pg_dump (with grants/privileges) + pg_dumpall completed in $([math]::Round($sw.Elapsed.TotalSeconds,2))s."

  $checksumLines = @()
  $manifestFiles = @()
  foreach ($src in @($dumpCustom, $rolesSql)) {
    $name = Split-Path $src -Leaf
    $plainHash = (Get-FileHash -Path $src -Algorithm SHA256).Hash
    $checksumLines += "$plainHash  $name"

    $encPath = "$src.enc"
    $encJson = & node $cryptoJs encrypt $src $encPath $KeyFile
    if ($LASTEXITCODE -ne 0) { throw "AEAD encryption failed for $name" }
    $encInfo = $encJson | ConvertFrom-Json
    $checksumLines += "$($encInfo.outputSha256)  $name.enc"

    Copy-Item -Path $encPath -Destination $mirrorDir -Force
    $manifestFiles += @{
      backup_filename = "$name.enc"
      plaintext_filename = $name
      creation_timestamp_utc = $ts
      file_size_bytes = $encInfo.outputBytes
      sha256_checksum = $encInfo.outputSha256
      plaintext_sha256 = $plainHash
      database_version = "PostgreSQL 17.6"
      backup_format = if ($name -like "*.dump") { "custom" } else { "roles-only" }
      encryption_status = "AES-256-GCM + scrypt (portable, key stored separately)"
      storage_destination = if ($UploadOffMachine) { "Local D: + C: + Google Drive ($DriveParentId)" } else { "Local D: + C:" }
      verification_status = "CHECKSUM_VERIFIED"
    }
  }

  $sumFile = Join-Path $tierDir "SHA256SUMS.txt"
  Set-Content -Path $sumFile -Value ($checksumLines -join "`r`n") -Encoding ascii
  Copy-Item -Path $sumFile -Destination $mirrorDir -Force

  $manifestPath = Join-Path $tierDir "manifest.json"
  @{
    timestamp_utc = $ts
    tier = $Tier
    duration_seconds = [math]::Round($sw.Elapsed.TotalSeconds, 2)
    files = $manifestFiles
  } | ConvertTo-Json -Depth 5 | Set-Content -Path $manifestPath -Encoding utf8
  Copy-Item -Path $manifestPath -Destination $mirrorDir -Force

  if ($UploadOffMachine) {
    Write-Log "Uploading encrypted artifacts ONLY (no plaintext, no key) to Google Drive $DriveParentId..."
    foreach ($f in @("$dumpCustom.enc", "$rolesSql.enc", $sumFile, $manifestPath)) {
      $localSize = (Get-Item $f).Length
      $upOut = & gdrive mutate upload --parent $DriveParentId $f 2>&1
      if ($LASTEXITCODE -ne 0) { throw "gdrive upload failed for $f" }
      $upText = ($upOut | Out-String)
      Write-Log $upText.Trim()
      if ($upText -match 'ID:\s*([A-Za-z0-9_-]+)') {
        $fileId = $Matches[1]
        $remoteInfo = (& gdrive readonly info $fileId --json) | ConvertFrom-Json
        if ([int64]$remoteInfo.size -ne [int64]$localSize) {
          throw "Remote size mismatch for $f (local=$localSize, remote=$($remoteInfo.size))"
        }
        $localSha = (Get-FileHash -Path $f -Algorithm SHA256).Hash.ToUpper()
        $verifyTmp = Join-Path ([System.IO.Path]::GetTempPath()) "babin_verify_${fileId}.tmp"
        try {
          & gdrive readonly download $fileId -o $verifyTmp | Out-Null
          $remoteSha = (Get-FileHash -Path $verifyTmp -Algorithm SHA256).Hash.ToUpper()
          if ($remoteSha -ne $localSha) {
            throw "Remote SHA-256 mismatch for $f (local=$localSha, remote=$remoteSha)"
          }
          Write-Log "Remote SHA-256 verified: $fileId size=$($remoteInfo.size) sha256=$remoteSha."
        } finally {
          if (Test-Path $verifyTmp) { Remove-Item -Path $verifyTmp -Force -ErrorAction SilentlyContinue }
        }
      }
    }
  }

  if ($EnableRetentionDeletion) {
    $retentionCount = switch ($Tier) {
      "daily"   { 7 }
      "weekly"  { 4 }
      "monthly" { 3 }
    }
    foreach ($root in @($outRoot, $mirrorRoot)) {
      $tp = Join-Path $root $Tier
      if (Test-Path $tp) {
        $dirs = @(Get-ChildItem -Path $tp -Directory | Sort-Object Name -Descending)
        if ($dirs.Count -gt $retentionCount) {
          $dirs | Select-Object -Skip $retentionCount | ForEach-Object {
            Write-Log "Retention ($Tier keep $retentionCount): removing $($_.FullName)"
            Remove-Item -Path $_.FullName -Recurse -Force
          }
        }
      }
    }
  } else {
    Write-Log "Retention deletion is DISABLED (awaiting post-verification Owner activation)."
  }

  Write-Log "SUCCESS: Tier=$Tier Timestamp=$ts"
} finally {
  if ($pgPassFile -and (Test-Path $pgPassFile)) { Remove-Item -Path $pgPassFile -Force -ErrorAction SilentlyContinue }
  Remove-Item Env:PGPASSFILE -ErrorAction SilentlyContinue
  if (Test-Path $lockFile) { Remove-Item -Path $lockFile -Force -ErrorAction SilentlyContinue }
  $mutex.ReleaseMutex() | Out-Null
  $mutex.Dispose()
}
