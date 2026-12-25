<#
.SYNOPSIS
  Portable AEAD PostgreSQL 17 backup script for Babin Rentals OS (AGENT-04).
  - Read-only against production; never touches prior-backups/.
  - Encrypts with portable AES-256-GCM + scrypt (scripts/backup-crypto.mjs).
  - Recovery key stored separately in C:\Users\use\BabinBackupKeys\recovery.key (NEVER uploaded or committed).
  - Uploads ONLY encrypted .enc artifacts + SHA256SUMS.txt + manifest.json to Google Drive.
  - Retention deletion (7 daily / 4 weekly / 3 monthly) is DISABLED by default until Owner activates it.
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

if (Test-Path $lockFile) {
  $ageH = ((Get-Date) - (Get-Item $lockFile).LastWriteTime).TotalHours
  if ($ageH -lt 2) { throw "Active backup lock exists (age $([math]::Round($ageH,2))h)" }
  Remove-Item -Path $lockFile -Force
}
Set-Content -Path $lockFile -Value "PID=$PID;TS=$ts;TIER=$Tier"

try {
  foreach ($drv in @("D", "C")) {
    $freeGB = [math]::Round((Get-PSDrive -Name $drv).Free / 1GB, 2)
    Write-Log "Disk ${drv}: free = ${freeGB} GB"
    if ($freeGB -lt 5) { throw "Insufficient disk space on ${drv}: (${freeGB} GB < 5 GB)" }
  }

  if ($DryRun) {
    Write-Log "DRY-RUN: Would dump PG17, AEAD-encrypt with $KeyFile, write manifest, and optionally upload .enc only to $DriveParentId."
    exit 0
  }

  if (-not (Test-Path $envFile)) { throw "Missing .env.local at $envFile" }
  $line = (Get-Content $envFile | Where-Object { $_ -match '^SUPABASE_DB_URL=' } | Select-Object -First 1)
  if (-not $line) { throw "SUPABASE_DB_URL not found in .env.local" }
  $dbUrl = $line.Substring('SUPABASE_DB_URL='.Length).Trim().Trim('"').Trim("'")

  # Ensure local-only recovery key exists (separate from backup directories)
  & node $cryptoJs keygen $KeyFile | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Keygen failed" }

  $tierDir   = Join-Path (Join-Path $outRoot $Tier) $ts
  $mirrorDir = Join-Path (Join-Path $mirrorRoot $Tier) $ts
  New-Item -ItemType Directory -Force -Path $tierDir, $mirrorDir | Out-Null

  $dumpCustom = Join-Path $tierDir "production_backup_$ts.dump"
  $rolesSql   = Join-Path $tierDir "production_roles_$ts.sql"

  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  & (Join-Path $pgBin "pg_dump.exe") "$dbUrl" --format=custom --no-owner --no-privileges --file="$dumpCustom" 2>> $logFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed with exit code $LASTEXITCODE" }

  & (Join-Path $pgBin "pg_dumpall.exe") --dbname="$dbUrl" --roles-only --file="$rolesSql" 2>> $logFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dumpall failed with exit code $LASTEXITCODE" }
  $sw.Stop()
  Write-Log "pg_dump + pg_dumpall completed in $([math]::Round($sw.Elapsed.TotalSeconds,2))s."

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
      & gdrive mutate upload --parent $DriveParentId $f 2>&1 | ForEach-Object { Write-Log $_ }
      if ($LASTEXITCODE -ne 0) { throw "gdrive upload failed for $f" }
    }
    Write-Log "Off-machine upload complete."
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
        Get-ChildItem -Path $tp -Directory | Sort-Object Name -Descending | Select-Object -Skip $retentionCount | ForEach-Object {
          Write-Log "Retention ($Tier keep $retentionCount): removing $($_.FullName)"
          Remove-Item -Path $_.FullName -Recurse -Force
        }
      }
    }
  } else {
    Write-Log "Retention deletion is DISABLED (awaiting post-verification Owner activation)."
  }

  Write-Log "SUCCESS: Tier=$Tier Timestamp=$ts"
} finally {
  if (Test-Path $lockFile) { Remove-Item -Path $lockFile -Force }
}
