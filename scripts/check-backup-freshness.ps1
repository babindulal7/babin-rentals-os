<#
.SYNOPSIS
  Separate local and remote backup freshness & integrity monitor for Babin Rentals OS (AGENT-04/AGENT-06).
  Reports local and remote (Google Drive) health independently; exits 0 only when checked targets are HEALTHY.
#>
param(
  [ValidateSet("regular", "daily", "weekly", "monthly")]
  [string]$Tier = "daily",
  [double]$MaxAgeHours = 24,
  [string]$BackupRoot = "D:\BabinDatabaseBackups\production-aead",
  [string]$DriveParentId = "1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1",
  [switch]$SkipRemoteCheck
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$tierDir = Join-Path $BackupRoot $Tier
$localStatus = "HEALTHY"
$localReason = $null
$latestName = $null
$ageHours = $null
$mismatches = @()
$expectedEncrypted = @()

if (-not (Test-Path $tierDir)) {
  $localStatus = "ALERT"
  $localReason = "Missing tier directory: $tierDir"
} else {
  $latest = Get-ChildItem -Path $tierDir -Directory | Sort-Object Name -Descending | Select-Object -First 1
  if (-not $latest) {
    $localStatus = "ALERT"
    $localReason = "No backup runs found in $tierDir"
  } else {
    $latestName = $latest.Name
    $ageHours = [math]::Round(((Get-Date).ToUniversalTime() - $latest.LastWriteTimeUtc).TotalHours, 2)
    $sumFile = Join-Path $latest.FullName "SHA256SUMS.txt"
    $manifestFile = Join-Path $latest.FullName "manifest.json"
    if (-not (Test-Path $sumFile) -or -not (Test-Path $manifestFile)) {
      $localStatus = "ALERT"
      $localReason = "Missing SHA256SUMS.txt or manifest.json"
    } else {
      foreach ($line in (Get-Content $sumFile)) {
        if ($line -match '^([A-Fa-f0-9]{64})\s+(.+)$') {
          $expected = $Matches[1].ToUpper()
          $fname = $Matches[2].Trim()
          if ($fname -like "*.enc") {
            $expectedEncrypted += $fname
            $fpath = Join-Path $latest.FullName $fname
            if (-not (Test-Path $fpath)) { $mismatches += "missing:$fname"; continue }
            $actual = (Get-FileHash -Path $fpath -Algorithm SHA256).Hash.ToUpper()
            if ($actual -ne $expected) { $mismatches += "hash_mismatch:$fname" }
          }
        }
      }
      if ($ageHours -gt $MaxAgeHours -or $mismatches.Count -gt 0) {
        $localStatus = "ALERT"
        $localReason = if ($mismatches.Count -gt 0) { "Checksum mismatch or missing local artifact" } else { "Local backup age ${ageHours}h exceeds ${MaxAgeHours}h" }
      }
    }
  }
}

$remoteStatus = "SKIPPED"
$remoteReason = $null
$remoteMissing = @()

if (-not $SkipRemoteCheck) {
  if (-not (Get-Command gdrive -ErrorAction SilentlyContinue)) {
    $remoteStatus = "ALERT"
    $remoteReason = "gdrive CLI not found on PATH"
  } else {
    $lsOut = & gdrive readonly tree $DriveParentId 2>&1
    if ($LASTEXITCODE -ne 0) {
      $remoteStatus = "ALERT"
      $remoteReason = "gdrive auth/list failed: $($lsOut | Out-String)".Trim()
    } else {
      $lsText = $lsOut | Out-String
      foreach ($fname in $expectedEncrypted) {
        if ($lsText -notmatch [regex]::Escape($fname)) {
          $remoteMissing += $fname
        }
      }
      if ($expectedEncrypted.Count -eq 0) {
        $remoteStatus = "ALERT"
        $remoteReason = "No local encrypted artifacts to verify remotely"
      } elseif ($remoteMissing.Count -gt 0) {
        $remoteStatus = "ALERT"
        $remoteReason = "Missing remote encrypted artifact(s): $($remoteMissing -join ', ')"
      } else {
        $remoteStatus = "HEALTHY"
      }
    }
  }
}

$overallStatus = if ($localStatus -eq "HEALTHY" -and ($remoteStatus -eq "HEALTHY" -or $remoteStatus -eq "SKIPPED")) { "HEALTHY" } else { "ALERT" }

Write-Output (@{
  status = $overallStatus
  tier = $Tier
  local = @{
    status = $localStatus
    latestRun = $latestName
    ageHours = $ageHours
    maxAgeHours = $MaxAgeHours
    mismatches = $mismatches
    reason = $localReason
  }
  remote = @{
    status = $remoteStatus
    driveParentId = $DriveParentId
    checkedArtifacts = $expectedEncrypted.Count
    missingArtifacts = $remoteMissing
    reason = $remoteReason
  }
} | ConvertTo-Json -Depth 4)

if ($overallStatus -ne "HEALTHY") { exit 1 }
exit 0
