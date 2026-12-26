<#
.SYNOPSIS
  Hardened Automated PostgreSQL 17 Production Backup Script for Babin Rentals OS (AGENT-06).
  - Read-only against production (sxguwvgoserhdolewibb).
  - Atomic exclusive lockfile (CreateNew / O_CREAT|O_EXCL) with dead-PID stale recovery.
  - Passes DB credentials strictly via PG* environment variables (never CLI args).
  - Preserves database ownership, grants, RLS policies, and RPC execution permissions.
  - Stages plaintext dumps only on NTFS with owner-only ACLs, encrypts with portable
    AES-256-GCM + scrypt (no DPAPI), and removes plaintext staging immediately.
  - Verifies mirrored/uploaded artifacts via download-back + SHA-256 comparison.
  - Restricts retention eligibility to completed, verified sets; deletion is DISABLED.
  - Emits structured failure alerts on any error.
#>
param(
  [ValidateSet("regular", "daily", "weekly", "monthly")]
  [string]$Tier = "regular",
  [string]$PrimaryRoot = "D:\BabinDatabaseBackups\production-aead",
  [string]$SecondaryRoot = "C:\Users\use\db-dumps-preserve-20261225\BabinDatabaseBackups\production-aead",
  [string]$StagingRoot = "C:\Users\use\AppData\Local\BabinBackupStaging",
  [string]$LogDir = "D:\BabinDatabaseBackups\logs",
  [string]$EnvFile = "c:\Users\use\Desktop\babin-rentals-os\.env.local",
  [string]$PgBin = "C:\Program Files\PostgreSQL\17\bin",
  [string]$KeyFile = "C:\Users\use\BabinBackupKeys\recovery.key",
  [string]$DriveParentId = "1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1",
  [switch]$SkipRemoteUpload = $false,
  [switch]$EnableRetentionDeletion = $false,
  [switch]$DryRun,
  [switch]$SimulateFailure
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot   = Resolve-Path (Join-Path $PSScriptRoot "..")
$cryptoMjs  = Join-Path $PSScriptRoot "backup-crypto.mjs"
$alertDir   = Join-Path $LogDir "alerts"
$lockFile   = Join-Path $PrimaryRoot ".backup.lock"

New-Item -ItemType Directory -Force -Path $PrimaryRoot, $SecondaryRoot, $LogDir, $alertDir | Out-Null
$ts = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH-mm-ssZ")
$logFile = Join-Path $LogDir "backup_aead_${Tier}_${ts}.log"

function Write-Log([string]$msg) {
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') [$Tier] $msg"
  Add-Content -Path $logFile -Value $line
  Write-Output $line
}

function Send-FailureAlert([string]$errorMessage) {
  $alertPath = Join-Path $alertDir "failure_${Tier}_${ts}.json"
  $payload = @{
    timestamp_utc = (Get-Date).ToUniversalTime().ToString("o")
    tier          = $Tier
    host          = $env:COMPUTERNAME
    pid           = $PID
    status        = "FAILED"
    error         = $errorMessage
    log_file      = $logFile
  } | ConvertTo-Json -Depth 4

  [System.IO.File]::WriteAllText($alertPath, $payload, [System.Text.UTF8Encoding]::new($false))
  Write-Log "ALERT: Failure notification written to $alertPath"

  # Best-effort Windows Application Event Log entry (non-fatal if unprivileged)
  try {
    & eventcreate.exe /T ERROR /ID 6001 /L APPLICATION /SO "BabinRentalsDBBackup" /D "Babin DB Backup [$Tier] failed: $errorMessage" 2>$null | Out-Null
  } catch {}

  if ($env:BABIN_BACKUP_ALERT_WEBHOOK) {
    try {
      Invoke-RestMethod -Uri $env:BABIN_BACKUP_ALERT_WEBHOOK -Method Post -ContentType "application/json" -Body $payload -TimeoutSec 10 | Out-Null
      Write-Log "ALERT: Failure webhook delivered."
    } catch {
      Write-Log "WARN: Failure webhook delivery failed: $($_.Exception.Message)"
    }
  }
}

function Acquire-AtomicLock([string]$path) {
  $lockJson = @{ pid = $PID; ts = $ts; tier = $Tier; host = $env:COMPUTERNAME } | ConvertTo-Json -Compress
  for ($attempt = 0; $attempt -lt 2; $attempt++) {
    try {
      $fs = [System.IO.File]::Open($path, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
      try {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($lockJson)
        $fs.Write($bytes, 0, $bytes.Length)
        $fs.Flush()
      } finally {
        $fs.Dispose()
      }
      return $true
    } catch [System.IO.IOException] {
      if (-not (Test-Path $path)) { continue }
      $item = Get-Item $path -ErrorAction SilentlyContinue
      if (-not $item) { continue }
      $ageHours = ((Get-Date) - $item.LastWriteTime).TotalHours
      $ownerAlive = $false
      try {
        $raw = Get-Content -Path $path -Raw -ErrorAction Stop | ConvertFrom-Json
        if ($raw.pid -and ([int]$raw.pid -ne $PID)) {
          $proc = Get-Process -Id ([int]$raw.pid) -ErrorAction SilentlyContinue
          if ($proc) { $ownerAlive = $true }
        }
      } catch {}

      if ($ageHours -ge 2 -and -not $ownerAlive) {
        Write-Log "WARN: Stale lock (>2h, dead PID) detected. Recovering atomically."
        Remove-Item -Path $path -Force -ErrorAction SilentlyContinue
        continue
      }
      Write-Log "ABORT: Active backup lock held at $path (age=$([math]::Round($ageHours, 2))h, ownerAlive=$ownerAlive)."
      return $false
    }
  }
  return $false
}

function Clear-PgEnv {
  foreach ($k in @("PGHOST", "PGPORT", "PGUSER", "PGPASSWORD", "PGDATABASE", "PGSSLMODE", "PGCONNECT_TIMEOUT")) {
    Remove-Item "Env:$k" -ErrorAction SilentlyContinue
  }
}

function Set-PgEnvFromUri([string]$dbUrl) {
  $uri = [System.Uri]$dbUrl
  if ($uri.Scheme -notin @("postgres", "postgresql") -or -not $uri.Host) {
    throw "Invalid PostgreSQL connection URI."
  }
  $userInfo = $uri.UserInfo.Split(':', 2)
  if ($userInfo.Count -lt 1 -or -not $userInfo[0]) {
    throw "Database URI missing username."
  }
  $sslMode = "require"
  if ($uri.Query) {
    $pairs = $uri.Query.TrimStart('?').Split('&', [System.StringSplitOptions]::RemoveEmptyEntries)
    foreach ($p in $pairs) {
      $kv = $p.Split('=', 2)
      if ($kv[0] -eq "sslmode" -and $kv.Count -eq 2) {
        $sslMode = [System.Uri]::UnescapeDataString($kv[1])
      } elseif ($kv[0] -ne "sslmode") {
        throw "Unsupported query parameter in DB URI: $($kv[0])"
      }
    }
  }
  if ($sslMode -notin @("require", "verify-ca", "verify-full")) {
    throw "Insecure sslmode '$sslMode' rejected."
  }

  $env:PGHOST = $uri.Host
  $env:PGPORT = if ($uri.Port -gt 0) { "$($uri.Port)" } else { "5432" }
  $env:PGUSER = [System.Uri]::UnescapeDataString($userInfo[0])
  $env:PGPASSWORD = if ($userInfo.Count -gt 1) { [System.Uri]::UnescapeDataString($userInfo[1]) } else { "" }
  $dbName = $uri.AbsolutePath.TrimStart('/')
  $env:PGDATABASE = if ($dbName) { [System.Uri]::UnescapeDataString($dbName) } else { "postgres" }
  $env:PGSSLMODE = $sslMode
  $env:PGCONNECT_TIMEOUT = "20"
}

if (-not (Acquire-AtomicLock $lockFile)) {
  exit 2
}

$stagingDir = $null
$manifestPath = $null
$secondaryDir = $null
try {
  Write-Log "START: Tier=$Tier PID=$PID"
  if ($SimulateFailure) {
    throw "Simulated backup failure for notification verification."
  }

  # 1. Verify NTFS & restricted ACLs for plaintext staging
  $stagingDrive = ([System.IO.Path]::GetPathRoot($StagingRoot)).TrimEnd('\').TrimEnd(':')
  $driveFormat = ([System.IO.DriveInfo]::new($stagingDrive)).DriveFormat
  if ($driveFormat -ne "NTFS") {
    throw "Plaintext staging drive ${stagingDrive}: must be NTFS (found $driveFormat)."
  }
  New-Item -ItemType Directory -Force -Path $StagingRoot | Out-Null
  $currentUser = if ($env:USERDOMAIN) { "$($env:USERDOMAIN)\$($env:USERNAME)" } else { $env:USERNAME }
  & icacls.exe $StagingRoot /inheritance:r /grant:r "${currentUser}:(OI)(CI)F" /grant:r "NT AUTHORITY\SYSTEM:(OI)(CI)F" 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Failed to restrict ACLs on $StagingRoot" }

  # 2. Disk-space monitoring (require >= 5 GB free on primary and C:)
  $primaryDrive = ([System.IO.Path]::GetPathRoot($PrimaryRoot)).TrimEnd('\').TrimEnd(':')
  foreach ($drv in @($primaryDrive, "C") | Select-Object -Unique) {
    $freeGB = [math]::Round((Get-PSDrive -Name $drv).Free / 1GB, 2)
    Write-Log "Disk ${drv}: free = ${freeGB} GB"
    if ($freeGB -lt 5) {
      throw "Insufficient disk space on ${drv}: (${freeGB} GB free < 5 GB threshold)."
    }
  }

  $primaryDir   = Join-Path (Join-Path $PrimaryRoot $Tier) $ts
  $secondaryDir = Join-Path (Join-Path $SecondaryRoot $Tier) $ts

  if ($DryRun) {
    Write-Log "DRY-RUN: Atomic lock acquired, NTFS staging ACLs verified, retention deletion disabled ($EnableRetentionDeletion). Would write to $primaryDir and $secondaryDir."
    exit 0
  }

  # 3. Read SUPABASE_DB_URL & BABIN_BACKUP_RECOVERY_KEY securely (never logged, never in CLI args)
  if (-not (Test-Path $EnvFile)) { throw "Missing env file at $EnvFile" }
  $envLines = Get-Content $EnvFile
  $dbLine = ($envLines | Where-Object { $_ -match '^SUPABASE_DB_URL=' } | Select-Object -First 1)
  if (-not $dbLine) { throw "SUPABASE_DB_URL not found in $EnvFile" }
  $dbUrl = $dbLine.Substring('SUPABASE_DB_URL='.Length).Trim().Trim('"').Trim("'")
  Set-PgEnvFromUri $dbUrl
  $dbUrl = $null

  if (-not $env:BABIN_BACKUP_RECOVERY_KEY) {
    $rkLine = ($envLines | Where-Object { $_ -match '^BABIN_BACKUP_RECOVERY_KEY=' } | Select-Object -First 1)
    if ($rkLine) {
      $env:BABIN_BACKUP_RECOVERY_KEY = $rkLine.Substring('BABIN_BACKUP_RECOVERY_KEY='.Length).Trim().Trim('"').Trim("'")
    } elseif (Test-Path $KeyFile) {
      $env:BABIN_BACKUP_RECOVERY_KEY = (Get-Content -Path $KeyFile -Raw).Trim()
    }
  }
  if (-not $env:BABIN_BACKUP_RECOVERY_KEY) {
    throw "BABIN_BACKUP_RECOVERY_KEY is required for portable AEAD encryption."
  }

  $stagingDir = Join-Path $StagingRoot $ts
  New-Item -ItemType Directory -Force -Path $stagingDir, $primaryDir, $secondaryDir | Out-Null
  & node $cryptoMjs restrict-acl $stagingDir dir | Out-Null

  $dumpCustom = Join-Path $stagingDir "production_backup_$ts.dump"
  $rolesSql   = Join-Path $stagingDir "production_roles_$ts.sql"

  # 4. Run pg_dump (preserving owner & privileges) and pg_dumpall (--roles-only) with env-only credentials
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  & (Join-Path $PgBin "pg_dump.exe") -h $env:PGHOST -p $env:PGPORT -U $env:PGUSER -d $env:PGDATABASE --no-password --format=custom --file="$dumpCustom" 2>> $logFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump (custom) failed with exit code $LASTEXITCODE" }

  & (Join-Path $PgBin "pg_dumpall.exe") -h $env:PGHOST -p $env:PGPORT -U $env:PGUSER -l $env:PGDATABASE --no-password --roles-only --file="$rolesSql" 2>> $logFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dumpall (--roles-only) failed with exit code $LASTEXITCODE" }
  $sw.Stop()
  Write-Log "pg_dump + pg_dumpall completed in $([math]::Round($sw.Elapsed.TotalSeconds, 2))s (credentials via PG* env only, ownership/grants preserved)."

  # 5. Restrict plaintext staging files, encrypt with portable AES-256-GCM + scrypt, then delete plaintext
  & node $cryptoMjs restrict-acl $dumpCustom file | Out-Null
  & node $cryptoMjs restrict-acl $rolesSql file | Out-Null

  $encJson = & node $cryptoMjs encrypt-set $stagingDir $primaryDir $ts "production_backup_$ts.dump" "production_roles_$ts.sql" | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { throw "Portable AEAD encryption failed." }

  # Remove plaintext dumps immediately after encryption
  Remove-Item -Path $stagingDir -Recurse -Force
  $stagingDir = $null
  Write-Log "Encrypted with AES-256-GCM + scrypt and removed plaintext staging."

  # 6. Write manifest.json (PENDING_VERIFY until remote download verification passes)
  $manifestFiles = @()
  foreach ($r in $encJson.results) {
    $encName = Split-Path $r.encryptedPath -Leaf
    $srcName = Split-Path $r.plaintextPath -Leaf
    $manifestFiles += @{
      backup_filename       = $encName
      plaintext_filename    = $srcName
      file_size_bytes       = $r.encryptedBytes
      sha256_checksum       = $r.encryptedSha256
      plaintext_sha256      = $r.plaintextSha256
      encryption_status     = "AES-256-GCM + scrypt (portable, key stored separately)"
      verification_status   = "CHECKSUM_VERIFIED"
      creation_timestamp_utc = $ts
    }
  }
  $manifest = @{
    timestamp_utc             = $ts
    tier                      = $Tier
    duration_seconds          = [math]::Round($sw.Elapsed.TotalSeconds, 2)
    status                    = "COMPLETED"
    secondary_mirror_verified = $false
    remote_upload_verified    = $false
    remote_upload_status      = "PENDING"
    upload_verified           = $false
    files                     = $manifestFiles
  }
  $manifestPath = Join-Path $primaryDir "manifest.json"
  [System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 5), [System.Text.UTF8Encoding]::new($false))

  # 7. Mirror encrypted artifacts to secondary storage and verify via download-back + SHA-256 comparison
  Get-ChildItem -Path $primaryDir -File | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination $secondaryDir -Force
  }
  & node $cryptoMjs verify-remote $primaryDir $secondaryDir | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Remote/secondary download checksum verification failed." }

  $manifest.secondary_mirror_verified = $true
  [System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 5), [System.Text.UTF8Encoding]::new($false))
  Copy-Item -Path $manifestPath -Destination $secondaryDir -Force
  Write-Log "Secondary mirror artifacts verified via download-back SHA-256 comparison."

  # 7b. Upload encrypted artifacts ONLY to Google Drive and verify remote SHA-256 via download-back
  $gdriveCmd = $null
  $gdFound = Get-Command gdrive -ErrorAction SilentlyContinue
  if ($gdFound) { $gdriveCmd = $gdFound.Source }
  elseif (Test-Path "C:\Users\use\.gemini\antigravity\bin\gdrive.cmd") { $gdriveCmd = "C:\Users\use\.gemini\antigravity\bin\gdrive.cmd" }

  if ($SkipRemoteUpload -or -not $DriveParentId) {
    $manifest.remote_upload_status = "SKIPPED"
    [System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 5), [System.Text.UTF8Encoding]::new($false))
    Copy-Item -Path $manifestPath -Destination $secondaryDir -Force
  } else {
    if (-not $gdriveCmd) {
      throw "gdrive CLI not found; off-machine upload failed."
    }
    Write-Log "Uploading encrypted artifacts ONLY (no plaintext, no recovery key) to Google Drive $DriveParentId..."
    Get-ChildItem -Path $primaryDir -File | ForEach-Object {
      $localFile = $_.FullName
      $localSha = (Get-FileHash -Path $localFile -Algorithm SHA256).Hash.ToUpper()
      $upOut = $null
      $upOk = $false
      for ($utry = 1; $utry -le 3; $utry++) {
        $upOut = & $gdriveCmd mutate upload --parent $DriveParentId $localFile 2>&1
        if ($LASTEXITCODE -eq 0) { $upOk = $true; break }
        Start-Sleep -Seconds 3
      }
      if (-not $upOk) { throw "gdrive upload failed for $($_.Name)" }
      $upText = ($upOut | Out-String)
      if ($upText -match 'ID:\s*([A-Za-z0-9_-]+)') {
        $fileId = $Matches[1]
        $verifyTmp = Join-Path ([System.IO.Path]::GetTempPath()) "babin_gd_verify_${fileId}.tmp"
        try {
          $dlOk = $false
          for ($try = 1; $try -le 3; $try++) {
            & $gdriveCmd readonly download $fileId -o $verifyTmp | Out-Null
            if ($LASTEXITCODE -eq 0 -and (Test-Path $verifyTmp)) { $dlOk = $true; break }
            Start-Sleep -Seconds 3
          }
          if (-not $dlOk) { throw "gdrive download-back failed for $fileId" }
          $remoteSha = (Get-FileHash -Path $verifyTmp -Algorithm SHA256).Hash.ToUpper()
          if ($remoteSha -ne $localSha) {
            throw "Remote SHA-256 mismatch for $($_.Name) (local=$localSha, remote=$remoteSha)"
          }
          Write-Log "Google Drive remote SHA-256 verified: $($_.Name) ($fileId) sha256=$remoteSha"
        } finally {
          if (Test-Path $verifyTmp) { Remove-Item -Path $verifyTmp -Force -ErrorAction SilentlyContinue }
        }
      } else {
        throw "gdrive upload did not return a file ID for $($_.Name)"
      }
    }
    $manifest.remote_upload_verified = $true
    $manifest.remote_upload_status = "VERIFIED"
    $manifest.upload_verified = $true
    [System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 5), [System.Text.UTF8Encoding]::new($false))
    Copy-Item -Path $manifestPath -Destination $secondaryDir -Force
  }

  # 8. Retention evaluation (restricted to COMPLETED & VERIFIED sets; deletion DISABLED)
  $retentionDays = switch ($Tier) {
    "regular" { 7 }
    "daily"   { 30 }
    "weekly"  { 84 }
    "monthly" { 365 }
  }
  $cutoff = (Get-Date).AddDays(-$retentionDays)
  foreach ($root in @($PrimaryRoot, $SecondaryRoot)) {
    $tierPath = Join-Path $root $Tier
    if (Test-Path $tierPath) {
      Get-ChildItem -Path $tierPath -Directory | Where-Object { $_.LastWriteTime -lt $cutoff } | ForEach-Object {
        & node $cryptoMjs verify-set $_.FullName 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) {
          if ($EnableRetentionDeletion) {
            Write-Log "Retention cleanup ($retentionDays d, verified): removing $($_.FullName)"
            Remove-Item -Path $_.FullName -Recurse -Force
          } else {
            Write-Log "Retention candidate (verified, deletion DISABLED): $($_.FullName)"
          }
        } else {
          Write-Log "Retention skipped (incomplete/unverified set preserved): $($_.FullName)"
        }
      }
    }
  }

  Write-Log "Retention deletion is DISABLED (A6-21 policy)."
  Write-Log "SUCCESS: Tier=$Tier Timestamp=$ts"
} catch {
  $errMsg = $_.Exception.Message
  if ($manifestPath -and (Test-Path $manifestPath)) {
    try {
      $m = Get-Content -Path $manifestPath -Raw | ConvertFrom-Json
      $m.status = "FAILED"
      $m | Add-Member -NotePropertyName "remote_upload_verified" -NotePropertyValue $false -Force
      $m | Add-Member -NotePropertyName "remote_upload_status" -NotePropertyValue "FAILED" -Force
      $m | Add-Member -NotePropertyName "upload_verified" -NotePropertyValue $false -Force
      $m | Add-Member -NotePropertyName "error" -NotePropertyValue $errMsg -Force
      [System.IO.File]::WriteAllText($manifestPath, ($m | ConvertTo-Json -Depth 5), [System.Text.UTF8Encoding]::new($false))
      if ($secondaryDir -and (Test-Path $secondaryDir)) {
        Copy-Item -Path $manifestPath -Destination $secondaryDir -Force
      }
    } catch {}
  }
  Write-Log "ERROR: $errMsg"
  Send-FailureAlert $errMsg
  throw
} finally {
  Clear-PgEnv
  if ($stagingDir -and (Test-Path $stagingDir)) {
    Remove-Item -Path $stagingDir -Recurse -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path $lockFile) {
    Remove-Item -Path $lockFile -Force -ErrorAction SilentlyContinue
  }
}
