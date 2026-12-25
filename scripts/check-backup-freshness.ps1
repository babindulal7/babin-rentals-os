<#
.SYNOPSIS
  Backup freshness & integrity monitor for Babin Rentals OS (AGENT-04).
  Separates local backup freshness from off-machine (Google Drive) freshness.
  Exits 0 ONLY if both local and off-machine backups are fresh, verified, and free of failure alerts.
#>
param(
  [ValidateSet("regular", "daily", "weekly", "monthly")]
  [string]$Tier = "regular",
  [double]$MaxAgeHours = 24,
  [string]$BackupRoot = "D:\BabinDatabaseBackups\production-aead",
  [string]$LogDir = "D:\BabinDatabaseBackups\logs"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$tierDir = Join-Path $BackupRoot $Tier
if (-not (Test-Path $tierDir)) {
  Write-Output (@{
    status = "ALERT"
    tier = $Tier
    localFreshness = @{ status = "ALERT"; reason = "Missing tier directory: $tierDir" }
    offMachineFreshness = @{ status = "ALERT"; reason = "Missing tier directory: $tierDir" }
  } | ConvertTo-Json -Depth 4)
  exit 1
}

$latest = Get-ChildItem -Path $tierDir -Directory | Sort-Object Name -Descending | Select-Object -First 1
if (-not $latest) {
  Write-Output (@{
    status = "ALERT"
    tier = $Tier
    localFreshness = @{ status = "ALERT"; reason = "No backup runs found in $tierDir" }
    offMachineFreshness = @{ status = "ALERT"; reason = "No backup runs found in $tierDir" }
  } | ConvertTo-Json -Depth 4)
  exit 1
}

$ageHours = [math]::Round(((Get-Date).ToUniversalTime() - $latest.LastWriteTimeUtc).TotalHours, 2)
$sumFile = Join-Path $latest.FullName "SHA256SUMS.txt"
$manifestFile = Join-Path $latest.FullName "manifest.json"

if (-not (Test-Path $sumFile) -or -not (Test-Path $manifestFile)) {
  Write-Output (@{
    status = "ALERT"
    tier = $Tier
    latestRun = $latest.Name
    ageHours = $ageHours
    localFreshness = @{ status = "ALERT"; reason = "Missing SHA256SUMS.txt or manifest.json" }
    offMachineFreshness = @{ status = "ALERT"; reason = "Missing manifest.json" }
  } | ConvertTo-Json -Depth 4)
  exit 1
}

$manifest = Get-Content -Path $manifestFile -Raw | ConvertFrom-Json
$mismatches = @()
foreach ($line in (Get-Content $sumFile)) {
  if ($line -match '^([A-Fa-f0-9]{64})\s+(.+)$') {
    $expected = $Matches[1].ToUpper()
    $fname = $Matches[2].Trim()
    if ($fname -like "*.enc") {
      $fpath = Join-Path $latest.FullName $fname
      if (-not (Test-Path $fpath)) { $mismatches += "missing:$fname"; continue }
      $actual = (Get-FileHash -Path $fpath -Algorithm SHA256).Hash.ToUpper()
      if ($actual -ne $expected) { $mismatches += "hash_mismatch:$fname" }
    }
  }
}

$localStatus = if ($manifest.status -eq "COMPLETED" -and $ageHours -le $MaxAgeHours -and $mismatches.Count -eq 0) { "HEALTHY" } else { "ALERT" }
$localReason = if ($localStatus -eq "HEALTHY") { "OK" } elseif ($manifest.status -ne "COMPLETED") { "Manifest status is $($manifest.status)" } elseif ($ageHours -gt $MaxAgeHours) { "Stale ($ageHours h > $MaxAgeHours h)" } else { "Checksum mismatches: $($mismatches -join ', ')" }

# Off-machine freshness requires verified remote upload and zero failure alert for the run
$alertFile = Join-Path (Join-Path $LogDir "alerts") "failure_${Tier}_$($latest.Name).json"
$hasRunAlert = Test-Path $alertFile
$remoteProp = $manifest.PSObject.Properties['remote_upload_verified']
$remoteStatusProp = $manifest.PSObject.Properties['remote_upload_status']
$remoteVerified = ($null -ne $remoteProp -and $remoteProp.Value -eq $true)
$remoteStatusText = if ($null -ne $remoteStatusProp) { [string]$remoteStatusProp.Value } else { "UNVERIFIED" }

$offMachineStatus = if ($manifest.status -eq "COMPLETED" -and $remoteVerified -and -not $hasRunAlert -and $ageHours -le $MaxAgeHours) { "HEALTHY" } else { "ALERT" }
$offMachineReason = if ($offMachineStatus -eq "HEALTHY") {
  "Remote upload SHA-256 verified"
} elseif ($hasRunAlert) {
  "Failure alert recorded: $alertFile"
} elseif (-not $remoteVerified) {
  "Remote off-machine upload not verified (remote_upload_status=$remoteStatusText)"
} elseif ($manifest.status -ne "COMPLETED") {
  "Manifest status is $($manifest.status)"
} else {
  "Stale ($ageHours h > $MaxAgeHours h)"
}

$overallStatus = if ($localStatus -eq "HEALTHY" -and $offMachineStatus -eq "HEALTHY") { "HEALTHY" } else { "ALERT" }

Write-Output (@{
  status = $overallStatus
  tier = $Tier
  latestRun = $latest.Name
  ageHours = $ageHours
  maxAgeHours = $MaxAgeHours
  mismatches = $mismatches
  localFreshness = @{
    status = $localStatus
    reason = $localReason
  }
  offMachineFreshness = @{
    status = $offMachineStatus
    remoteUploadStatus = $remoteStatusText
    remoteUploadVerified = $remoteVerified
    failureAlertPresent = $hasRunAlert
    reason = $offMachineReason
  }
} | ConvertTo-Json -Depth 4)

if ($overallStatus -ne "HEALTHY") { exit 1 }
exit 0
