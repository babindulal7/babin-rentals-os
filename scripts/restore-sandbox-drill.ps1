# Owner-only physical restore into a NEW disposable local sandbox.
[CmdletBinding()]
param (
    [Parameter(Mandatory=$true)][string]$BackupFile,
    [Parameter(Mandatory=$true)][string]$SourceEvidence,
    [Parameter(Mandatory=$true)][string]$ReportFile,
    [string]$TargetDatabase = "babin_restore_sandbox",
    [string]$PgUser = "postgres",
    [int]$PgPort = 5432,
    [switch]$ConfirmIsolatedLocalSandbox
)
$ErrorActionPreference = 'Stop'
if (-not $ConfirmIsolatedLocalSandbox) { throw "Confirm a disposable local PostgreSQL instance with outbound access disabled." }
if ($TargetDatabase -cnotmatch '^babin_restore_sandbox(?:_[a-z0-9_]+)?$' -or
    $PgUser -notmatch '^[a-zA-Z_][a-zA-Z0-9_]*$' -or $PgPort -lt 1 -or $PgPort -gt 65535) {
    throw "Invalid local sandbox database, port or user."
}
foreach ($ver in @('17', '18', '16', '15')) {
    $pgBin = "C:\Program Files\PostgreSQL\$ver\bin"
    if ((Test-Path $pgBin) -and ($env:PATH -notlike "*$pgBin*")) {
        $env:PATH = "$pgBin;$env:PATH"
    }
}
foreach ($tool in @('psql.exe', 'createdb.exe', 'node')) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "Required local tool unavailable: $tool" }
}
$backup = (Resolve-Path -LiteralPath $BackupFile).Path
$source = (Resolve-Path -LiteralPath $SourceEvidence).Path
$report = [IO.Path]::GetFullPath($ReportFile)
$verifier = Join-Path $PSScriptRoot 'restore-sandbox-drill.mjs'
& node $verifier $backup $TargetDatabase $source $report "$PgPort" $PgUser --preflight
if ($LASTEXITCODE -ne 0) { throw "Source evidence preflight failed; nothing restored." }

# Never inherit a connection target, password, service or PostgreSQL options.
Get-ChildItem Env: | Where-Object { $_.Name -like 'PG*' } | ForEach-Object {
    Remove-Item -LiteralPath ("Env:" + $_.Name)
}
$env:PGCONNECT_TIMEOUT = '5'
try {
    $secure = Read-Host -AsSecureString "Enter disposable local PostgreSQL password"
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    # Never drop or reuse any existing database. An existing name fails.
    & createdb.exe -w -h 127.0.0.1 -p $PgPort -U $PgUser --maintenance-db=postgres $TargetDatabase
    if ($LASTEXITCODE -ne 0) { throw "Sandbox creation failed; choose a fresh name. No existing database was dropped." }
    & psql.exe -X -w -v ON_ERROR_STOP=1 --single-transaction -h 127.0.0.1 -p $PgPort -U $PgUser -d $TargetDatabase -f $backup -q
    if ($LASTEXITCODE -ne 0) { throw "Physical restore failed; no reconciliation report generated." }
    & node $verifier $backup $TargetDatabase $source $report "$PgPort" $PgUser
    if ($LASTEXITCODE -ne 0) { throw "Restore reconciliation failed; P0-01 remains open." }
    Write-Host "Local restore completed and aggregates match. Owner acceptance remains pending."
}
finally {
    $env:PGPASSWORD = $null
    $env:PGCONNECT_TIMEOUT = $null
}
