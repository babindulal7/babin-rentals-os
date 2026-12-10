<#
.SYNOPSIS
  Read-only storage and Docker preflight for the Windows disposable PostgreSQL lane.

.DESCRIPTION
  Measures C: and D: free space, finds the tools, reads the Docker endpoint and
  locates the Docker data VHDX. Writes an evidence JSON file and a step summary.
  It starts nothing, stops nothing, moves nothing and prints no secret values.

  Exits 1 when a gate fails. The gates are fixed and are never lowered here.

.PARAMETER EvidenceDir
  Directory for the sanitized JSON evidence file. Defaults to D:\BabinQA\artifacts.

.PARAMETER ExpectedRunner
  Runner name this lane accepts. Defaults to BABIN-WIN-01.

.PARAMETER Manual
  Read-only measurement on the owner's machine outside a GitHub runner. It
  skips the runner-identity gate only; the environment, Docker, free-space and
  VHDX gates still run and are never lowered.
#>
param (
    [string]$EvidenceDir = 'D:\BabinQA\artifacts',
    [string]$ExpectedRunner = 'BABIN-WIN-01',
    [switch]$Manual
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

function Get-FreeGiB([string]$Name) {
    $drive = Get-PSDrive -Name $Name -ErrorAction SilentlyContinue
    if (-not $drive) { return $null }
    return [string]::Format([cultureinfo]::InvariantCulture, '{0}', [math]::Round($drive.Free / 1GB, 2))
}

function Assert-Tools {
    $found = @{}
    foreach ($tool in @('docker', 'node', 'git')) {
        $command = Get-Command $tool -ErrorAction SilentlyContinue
        $found[$tool] = if ($command) { $command.Source } else { $null }
    }
    if (-not $found['docker'] -or -not $found['node'] -or -not $found['git']) {
        throw 'docker, node and git must all be on PATH'
    }
    return $found
}

$tools = Assert-Tools
$cFree = Get-FreeGiB 'C'
$dFree = Get-FreeGiB 'D'
$context = (& docker context show 2>$null | Out-String).Trim()
$endpoint = (& docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}' 2>$null | Out-String).Trim()
$osType = (& docker --context desktop-linux info --format '{{.OSType}}' 2>$null | Out-String).Trim()
$vhdx = @()
$wslDir = Join-Path $env:LOCALAPPDATA 'Docker\wsl'
if (Test-Path $wslDir) {
    $vhdx = @(Get-ChildItem $wslDir -Filter *.vhdx -Recurse -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
}

New-Item -ItemType Directory -Force -Path $EvidenceDir | Out-Null
if (-not (Test-Path $EvidenceDir)) {
    # A silent no-op here would fail later with a confusing Out-File error.
    throw "Evidence directory could not be created: $EvidenceDir"
}
$evidence = [ordered]@{
    measured_at_utc      = [datetime]::UtcNow.ToString('o')
    runner_name          = $env:RUNNER_NAME
    runner_os            = $env:RUNNER_OS
    runner_arch          = $env:RUNNER_ARCH
    runner_environment   = $env:RUNNER_ENVIRONMENT
    free_gib             = [ordered]@{ c = $cFree; d = $dFree }
    tools                = $tools
    docker_context       = $context
    docker_endpoint      = $endpoint
    docker_os_type       = $osType
    docker_vhdx          = $vhdx
    workspace            = $env:GITHUB_WORKSPACE
    temp                 = $env:TEMP
}
$evidenceFile = Join-Path $EvidenceDir 'windows-preflight.json'
$evidence | ConvertTo-Json -Depth 5 | Out-File -FilePath $evidenceFile -Encoding utf8

$summary = @(
    '### Windows disposable preflight (read-only)'
    "- Runner: $($env:RUNNER_NAME) ($($env:RUNNER_OS)/$($env:RUNNER_ARCH))"
    "- Free space: C: $cFree GiB (gate 10), D: $dFree GiB (gate 20)"
    "- Docker context: $context"
    "- Docker endpoint: $endpoint"
    "- Docker VHDX count: $($vhdx.Count)"
    '- Nothing was started, stopped, moved or deleted.'
)
if ($env:GITHUB_STEP_SUMMARY) { $summary | Out-File -FilePath $env:GITHUB_STEP_SUMMARY -Append -Encoding utf8 }
$summary | ForEach-Object { Write-Output $_ }

if ($env:RUNNER_OS -and $env:RUNNER_OS -ne 'Windows') { throw 'This preflight is Windows only' }

if ($Manual) {
    Write-Output 'Manual mode: the runner-identity gate is skipped; every other gate still applies.'
} else {
    node (Join-Path $repoRoot 'scripts/windows/disposable-guards.mjs') runner --expected $ExpectedRunner
    if ($LASTEXITCODE -ne 0) { throw 'Runner identity gate failed' }
}
node (Join-Path $repoRoot 'scripts/windows/disposable-guards.mjs') env
if ($LASTEXITCODE -ne 0) { throw 'Environment override gate failed' }
node (Join-Path $repoRoot 'scripts/windows/disposable-guards.mjs') docker --context $context --endpoint $endpoint
if ($LASTEXITCODE -ne 0) { throw 'Docker endpoint gate failed' }
node (Join-Path $repoRoot 'scripts/windows/disposable-guards.mjs') disk --c $cFree --d $dFree
if ($LASTEXITCODE -ne 0) { throw 'Free-space gate failed; activation stops' }
$vhdxJson = ConvertTo-Json -InputObject @($vhdx) -Compress
node (Join-Path $repoRoot 'scripts/windows/disposable-guards.mjs') vhdx --paths $vhdxJson
if ($LASTEXITCODE -ne 0) { throw 'Docker VHDX location gate failed' }

Write-Output "Evidence written: $evidenceFile"
