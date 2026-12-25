<#
.SYNOPSIS
  Backup freshness & integrity monitor for Babin Rentals OS (AGENT-04).
  Exits 0 if latest AEAD backup is within MaxAgeHours and checksums match; exits 1 on stale/missing/corrupt backup.
#>
param(
  [ValidateSet("regular", "daily", "weekly", "monthly")]
  [string]$Tier = "regular",
  [double]$MaxAgeHours = 24,
  [string]$BackupRoot = "D:\BabinDatabaseBackups\production-aead"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$tierDir = Join-Path $BackupRoot $Tier
if (-not (Test-Path $tierDir)) {
  Write-Output (@{ status = "ALERT"; reason = "Missing tier directory: $tierDir" } | ConvertTo-Json)
  exit 1
}

$latest = Get-ChildItem -Path $tierDir -Directory | Sort-Object Name -Descending | Select-Object -First 1
if (-not $latest) {
  Write-Output (@{ status = "ALERT"; reason = "No backup runs found in $tierDir" } | ConvertTo-Json)
  exit 1
}

$ageHours = [math]::Round(((Get-Date).ToUniversalTime() - $latest.LastWriteTimeUtc).TotalHours, 2)
$sumFile = Join-Path $latest.FullName "SHA256SUMS.txt"
$manifestFile = Join-Path $latest.FullName "manifest.json"

if (-not (Test-Path $sumFile) -or -not (Test-Path $manifestFile)) {
  Write-Output (@{ status = "ALERT"; run = $latest.Name; ageHours = $ageHours; reason = "Missing SHA256SUMS.txt or manifest.json" } | ConvertTo-Json)
  exit 1
}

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

$status = if ($ageHours -le $MaxAgeHours -and $mismatches.Count -eq 0) { "HEALTHY" } else { "ALERT" }
Write-Output (@{
  status = $status
  tier = $Tier
  latestRun = $latest.Name
  ageHours = $ageHours
  maxAgeHours = $MaxAgeHours
  mismatches = $mismatches
} | ConvertTo-Json)

if ($status -ne "HEALTHY") { exit 1 }
exit 0
