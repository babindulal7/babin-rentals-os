# Isolated restore drill for an owner-approved, checksum-pinned PostgreSQL dump.
param (
    [Parameter(Mandatory)][string]$BackupFile,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{64}$')][string]$ExpectedSha256,
    [Parameter(Mandatory)][ValidatePattern('^babin_restore_sandbox(?:_[a-z0-9_]{1,30})?$')][string]$TargetDatabase,
    [Parameter(Mandatory)][ValidateRange(1, 65535)][int]$PgPort,
    [Parameter(Mandatory)][string]$ReportFile,
    [ValidatePattern('^[a-zA-Z_][a-zA-Z0-9_]{0,62}$')][string]$PgUser = 'postgres',
    [string]$PgBin = 'C:\Program Files\PostgreSQL\17\bin',
    [switch]$NoPasswordPrompt
)

$ErrorActionPreference = 'Stop'
$resolvedBackup = (Resolve-Path -LiteralPath $BackupFile).ProviderPath
$reportPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ReportFile)
if (Test-Path -LiteralPath $reportPath) { throw 'Choose a fresh evidence report path.' }
$psql = Join-Path $PgBin 'psql.exe'
$createdb = Join-Path $PgBin 'createdb.exe'
foreach ($client in @($psql, $createdb)) {
    if (!(Test-Path -LiteralPath $client -PathType Leaf)) { throw 'PostgreSQL client tool is missing from the selected bin directory.' }
}
$verifier = Join-Path $PSScriptRoot 'restore-sandbox-drill.mjs'
& node $verifier validate $resolvedBackup $ExpectedSha256
if ($LASTEXITCODE -ne 0) { throw 'Restore input validation failed.' }

$savedPath = $env:Path
$savedPg = @(Get-ChildItem Env: | Where-Object Name -match '^PG' | ForEach-Object { @{ Name = $_.Name; Value = $_.Value } })
try {
    foreach ($variable in $savedPg) {
        if ($variable.Name -ine 'PGPASSWORD') { Remove-Item -LiteralPath ('Env:' + $variable.Name) }
    }
    $env:Path = "$PgBin;$env:Path"
    if (!$env:PGPASSWORD -and !$NoPasswordPrompt) {
        $secure = Read-Host -AsSecureString "Enter the isolated PostgreSQL account password"
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        try { $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    }

    $connection = @('-h', '127.0.0.1', '-p', $PgPort.ToString(), '-U', $PgUser, '-w')
    # A pre-existing database is an error and is never dropped or reused.
    & $createdb @connection --maintenance-db=postgres -- $TargetDatabase *> $null
    if ($LASTEXITCODE -ne 0) { throw 'Could not create a fresh sandbox database. Check the local cluster and choose an unused name.' }

    # Trusted plain-text pg_dump. Avoid printing underlying SQL errors that may include data.
    & $psql @connection -X -q -v ON_ERROR_STOP=1 -d $TargetDatabase -f $resolvedBackup *> $null
    if ($LASTEXITCODE -ne 0) { throw 'Restore stopped on a SQL error. No verification report was generated.' }

    & node $verifier verify $resolvedBackup $ExpectedSha256 $TargetDatabase '127.0.0.1' $PgPort $PgUser $reportPath
    if ($LASTEXITCODE -ne 0) { throw 'Restore verification failed. Review the isolated database before retrying.' }
}
finally {
    $env:Path = $savedPath
    $env:PGPASSWORD = $null
    foreach ($variable in $savedPg) { Set-Item -LiteralPath ('Env:' + $variable.Name) -Value $variable.Value }
}
