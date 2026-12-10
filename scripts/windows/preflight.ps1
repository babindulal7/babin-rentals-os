<#
.SYNOPSIS
  Read-only storage and Docker preflight for the Windows disposable PostgreSQL lane.

.DESCRIPTION
  Measures C: and D: free space, finds the tools, records the Docker context and
  endpoint, the state of the Docker engine and the real location of the Docker
  data disk. Writes an evidence JSON file and a step summary. It starts nothing,
  stops nothing, moves nothing and prints no secret values.

  A failing native command (for example a Docker engine that cannot start) is
  recorded as structured data and reported as a gate failure. It never stops the
  script with a raw PowerShell error first, because that would lose the evidence.

  Exits 1 when a gate fails. The gates are fixed and are never lowered here.

.PARAMETER EvidenceDir
  Directory for the sanitized JSON evidence file. Defaults to D:\BabinQA\artifacts.

.PARAMETER ExpectedRunner
  Runner name this lane accepts. Defaults to BABIN-WIN-01.

.PARAMETER Manual
  Read-only measurement on the owner's machine outside a GitHub runner. It
  skips the runner-identity gate only; the environment, Docker, free-space and
  data-disk gates still run and are never lowered.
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

<#
  Run one native command and return a result object instead of throwing.

  With $ErrorActionPreference = 'Stop', a native command that writes to stderr
  becomes a terminating NativeCommandError, so the script would die with a stack
  trace before it could write evidence. This helper keeps the failure as data.

  A command only counts as ok when it exits 0 AND wrote nothing to stderr: a
  stopped Docker engine can print its error and still report exit 0.
#>
function Invoke-Native {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [string[]]$Arguments = @()
    )
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $records = @(& $FilePath @Arguments 2>&1)
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previous
    }
    $errors = @($records | Where-Object { $_ -is [System.Management.Automation.ErrorRecord] })
    $stdout = (@($records | Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] } | ForEach-Object { [string]$_ }) -join "`n").Trim()
    $stderr = (@($errors | ForEach-Object { $_.ToString() }) -join "`n").Trim()
    if ($null -eq $code) { $code = -1 }
    return [pscustomobject]@{
        exit_code = [int]$code
        ok        = ([int]$code -eq 0 -and -not $stderr)
        stdout    = $stdout
        stderr    = $stderr
    }
}

$tools = Assert-Tools
$cFree = Get-FreeGiB 'C'
$dFree = Get-FreeGiB 'D'
$wslDir = Join-Path $env:LOCALAPPDATA 'Docker\wsl'

# --- Docker facts: each call is captured, none can stop the script ----------
$docker = [ordered]@{
    context      = $null
    endpoint     = $null
    os_type      = $null
    engine_ok    = $false
    engine_error = $null
}
$contextProbe = Invoke-Native 'docker' @('context', 'show')
if ($contextProbe.ok) {
    $docker.context = $contextProbe.stdout
} else {
    $docker.engine_error = 'docker context show: ' + $contextProbe.stderr + $contextProbe.stdout
}
$endpointProbe = Invoke-Native 'docker' @('context', 'inspect', 'desktop-linux', '--format', '{{.Endpoints.docker.Host}}')
if ($endpointProbe.ok) {
    $docker.endpoint = $endpointProbe.stdout
} elseif (-not $docker.engine_error) {
    $docker.engine_error = 'docker context inspect: ' + $endpointProbe.stderr + $endpointProbe.stdout
}
$infoProbe = Invoke-Native 'docker' @('--context', 'desktop-linux', 'info', '--format', '{{.OSType}}')
if ($infoProbe.ok) {
    $docker.os_type = $infoProbe.stdout
    $docker.engine_ok = $true
} else {
    $docker.engine_error = 'docker info: ' + $infoProbe.stderr + $infoProbe.stdout
}

# --- Docker storage facts: junction-aware, read-only ------------------------
$storageProbe = Invoke-Native 'node' @(
    (Join-Path $repoRoot 'scripts/windows/storage-inspect.mjs'), '--wsl', $wslDir, '--json'
)
$storage = $null
$storageError = $null
if ($storageProbe.ok) {
    try {
        $storage = $storageProbe.stdout | ConvertFrom-Json -ErrorAction Stop
    } catch {
        $storageError = 'the storage facts were not valid JSON'
    }
} else {
    $storageError = 'storage inspection failed: ' + $storageProbe.stderr + $storageProbe.stdout
}

New-Item -ItemType Directory -Force -Path $EvidenceDir | Out-Null
if (-not (Test-Path $EvidenceDir)) {
    # A silent no-op here would fail later with a confusing Out-File error.
    throw "Evidence directory could not be created: $EvidenceDir"
}
$evidence = [ordered]@{
    measured_at_utc       = [datetime]::UtcNow.ToString('o')
    runner_name           = $env:RUNNER_NAME
    runner_os             = $env:RUNNER_OS
    runner_arch           = $env:RUNNER_ARCH
    runner_environment    = $env:RUNNER_ENVIRONMENT
    free_gib              = [ordered]@{ c = $cFree; d = $dFree }
    tools                 = $tools
    docker                = $docker
    docker_storage        = $storage
    docker_storage_error  = $storageError
    workspace             = $env:GITHUB_WORKSPACE
    temp                  = $env:TEMP
}
$evidenceFile = Join-Path $EvidenceDir 'windows-preflight.json'
$evidence | ConvertTo-Json -Depth 8 | Out-File -FilePath $evidenceFile -Encoding utf8

$dataDisk = if ($storage -and $storage.data_vhdx) { @($storage.data_vhdx) } else { @() }
$summary = @(
    '### Windows disposable preflight (read-only)'
    "- Runner: $($env:RUNNER_NAME) ($($env:RUNNER_OS)/$($env:RUNNER_ARCH))"
    "- Free space: C: $cFree GiB (gate 10), D: $dFree GiB (gate 20)"
    "- Docker context: $($docker.context)"
    "- Docker endpoint: $($docker.endpoint)"
    "- Docker engine: $(if ($docker.engine_ok) { 'ready (' + $docker.os_type + ')' } else { 'NOT READY - ' + $docker.engine_error })"
    "- Docker data disk: $(if ($dataDisk.Count -gt 0) { $dataDisk -join ', ' } else { 'not found' })"
    "- VM operating-system disk(s), allowed on C:: $(if ($storage) { @($storage.vm_vhdx).Count } else { 'unknown' })"
    '- Nothing was started, stopped, moved or deleted.'
)
if ($env:GITHUB_STEP_SUMMARY) { $summary | Out-File -FilePath $env:GITHUB_STEP_SUMMARY -Append -Encoding utf8 }
$summary | ForEach-Object { Write-Output $_ }

if ($env:RUNNER_OS -and $env:RUNNER_OS -ne 'Windows') { throw 'This preflight is Windows only' }

# --- Gates: runner -> environment -> docker -> engine -> disk -> data disk ---
if ($Manual) {
    Write-Output 'Manual mode: the runner-identity gate is skipped; every other gate still applies.'
} else {
    node (Join-Path $repoRoot 'scripts/windows/disposable-guards.mjs') runner --expected $ExpectedRunner
    if ($LASTEXITCODE -ne 0) { throw 'Runner identity gate failed' }
}
node (Join-Path $repoRoot 'scripts/windows/disposable-guards.mjs') env
if ($LASTEXITCODE -ne 0) { throw 'Environment override gate failed' }
node (Join-Path $repoRoot 'scripts/windows/disposable-guards.mjs') docker --context $docker.context --endpoint $docker.endpoint
if ($LASTEXITCODE -ne 0) { throw 'Docker endpoint gate failed' }
if (-not $docker.engine_ok) {
    throw "Docker engine gate failed: the engine did not report a Linux engine. $($docker.engine_error) Evidence: $evidenceFile"
}
node (Join-Path $repoRoot 'scripts/windows/disposable-guards.mjs') disk --c $cFree --d $dFree
if ($LASTEXITCODE -ne 0) { throw 'Free-space gate failed; activation stops' }
if (-not $storage) {
    throw "Docker data disk gate failed: storage could not be inspected. $storageError Evidence: $evidenceFile"
}
# The guard reads this file: PowerShell 5.1 mangles native arguments that
# contain quote characters, so an inline JSON list would arrive unparseable.
$storageFile = Join-Path $EvidenceDir 'docker-storage.json'
$storage | ConvertTo-Json -Depth 8 | Out-File -FilePath $storageFile -Encoding utf8
node (Join-Path $repoRoot 'scripts/windows/disposable-guards.mjs') vhdx --facts $storageFile
if ($LASTEXITCODE -ne 0) { throw "Docker data disk gate failed. Evidence: $evidenceFile" }

Write-Output "Evidence written: $evidenceFile"
