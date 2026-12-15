<#
.SYNOPSIS
    Safely restores a PostgreSQL custom-format backup (.dump) on Windows Server.
    NEVER drops or overwrites an existing non-empty database without explicit typed confirmation
    and takes an automatic safety backup first if overwriting is explicitly confirmed.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$DumpPath,
    [string]$TargetDb = ""
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "_common.ps1")

if (-not (Test-Path $DumpPath)) {
    Write-Error "Backup dump file not found: $DumpPath"
    exit 1
}

$repoRoot = Get-BharatTraqRoot
$envMap = Read-DotEnv -EnvPath (Join-Path $repoRoot ".env")
$pgBin = Find-PostgresBinDir -EnvMap $envMap
if (-not $pgBin) {
    Write-Error "psql.exe / pg_restore.exe not found. Set PG_BIN_DIR in .env or add PostgreSQL bin to PATH."
    exit 1
}

$pythonExe = Resolve-PythonExe -RepoRoot $repoRoot
$dbUrl = $envMap["DATABASE_URL"]
if ([string]::IsNullOrWhiteSpace($dbUrl)) {
    Write-Error "DATABASE_URL is not set in .env."
    exit 1
}

$parsedJson = & $pythonExe -c "import json, sys, urllib.parse as u; p = u.urlparse(sys.argv[1]); print(json.dumps({'user': u.unquote(p.username or 'postgres'), 'password': u.unquote(p.password or ''), 'host': p.hostname or '127.0.0.1', 'port': str(p.port or 5432), 'db': (p.path or '/bt_sn_db').lstrip('/')}))" $dbUrl
$dbInfo = $parsedJson | ConvertFrom-Json
if ([string]::IsNullOrWhiteSpace($TargetDb)) { $TargetDb = $dbInfo.db }

if ($TargetDb -notmatch "^[A-Za-z0-9_]+$") {
    Write-Error "Invalid database name '$TargetDb'."
    exit 1
}

$psql = Join-Path $pgBin "psql.exe"
$pgDump = Join-Path $pgBin "pg_dump.exe"
$pgRestore = Join-Path $pgBin "pg_restore.exe"

$env:PGPASSWORD = $dbInfo.password
try {
    Write-Host "[1/4] Verifying dump readability..." -ForegroundColor Cyan
    & $pgRestore --list $DumpPath | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Invalid or unreadable custom-format dump: $DumpPath" }

    Write-Host "[2/4] Inspecting target database '$TargetDb'..." -ForegroundColor Cyan
    $exists = (& $psql -h $dbInfo.host -p $dbInfo.port -U $dbInfo.user -d postgres -t -A -c "SELECT 1 FROM pg_database WHERE datname='$TargetDb';").Trim()
    if ($exists -eq "1") {
        $tblCount = [int]((& $psql -h $dbInfo.host -p $dbInfo.port -U $dbInfo.user -d $TargetDb -t -A -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public';").Trim())
        if ($tblCount -gt 0) {
            Write-Warning "Database '$TargetDb' already exists with $tblCount table(s)."
            Write-Host "Tip: Use -TargetDb ${TargetDb}_test for non-destructive recovery testing." -ForegroundColor Cyan
            $confirm = Read-Host "To take a pre-restore safety backup and replace '$TargetDb', type 'RESTORE $TargetDb'"
            if ($confirm -ne "RESTORE $TargetDb") {
                Write-Host "Aborted. No database records were modified." -ForegroundColor Yellow
                exit 1
            }
            $safetyDir = Join-Path $repoRoot (if ($envMap["BACKUP_DIR"]) { $envMap["BACKUP_DIR"] } else { "backups" })
            New-Item -ItemType Directory -Path $safetyDir -Force | Out-Null
            $safetyFile = Join-Path $safetyDir ("pre_restore_safety_${TargetDb}_" + (Get-Date -Format "yyyyMMdd_HHmmss") + ".dump")
            Write-Host "Saving pre-restore safety dump -> $safetyFile ..." -ForegroundColor Cyan
            & $pgDump -h $dbInfo.host -p $dbInfo.port -U $dbInfo.user -d $TargetDb -Fc --no-owner --no-acl -f $safetyFile
            if ($LASTEXITCODE -ne 0) { throw "Safety backup failed; aborting restore." }

            & $psql -h $dbInfo.host -p $dbInfo.port -U $dbInfo.user -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$TargetDb' AND pid <> pg_backend_pid();" | Out-Null
            & $psql -h $dbInfo.host -p $dbInfo.port -U $dbInfo.user -d postgres -c "DROP DATABASE `"$TargetDb`";"
            & $psql -h $dbInfo.host -p $dbInfo.port -U $dbInfo.user -d postgres -c "CREATE DATABASE `"$TargetDb`" OWNER `"$($dbInfo.user)`";"
        }
    } else {
        Write-Host "Creating new empty database '$TargetDb'..." -ForegroundColor Cyan
        & $psql -h $dbInfo.host -p $dbInfo.port -U $dbInfo.user -d postgres -c "CREATE DATABASE `"$TargetDb`" OWNER `"$($dbInfo.user)`";"
    }

    Write-Host "[3/4] Restoring backup into '$TargetDb'..." -ForegroundColor Cyan
    & $pgRestore --no-owner --no-acl --exit-on-error -h $dbInfo.host -p $dbInfo.port -U $dbInfo.user -d $TargetDb $DumpPath
    if ($LASTEXITCODE -ne 0) { throw "pg_restore failed with exit code $LASTEXITCODE" }

    Write-Host "[4/4] Verifying restored record counts..." -ForegroundColor Cyan
    $verifySql = @"
SELECT 'users' AS tbl, COUNT(*) AS cnt FROM users
UNION ALL SELECT 'roles', COUNT(*) FROM roles
UNION ALL SELECT 'products', COUNT(*) FROM products
UNION ALL SELECT 'gtin_store', COUNT(*) FROM gtin_store
UNION ALL SELECT 'batches', COUNT(*) FROM batches
UNION ALL SELECT 'serials', COUNT(*) FROM serials
UNION ALL SELECT 'sgtin_codes', COUNT(*) FROM sgtin_codes
UNION ALL SELECT 'code_pool', COUNT(*) FROM code_pool
UNION ALL SELECT 'packaging_lines', COUNT(*) FROM packaging_lines
UNION ALL SELECT 'audit_logs', COUNT(*) FROM audit_logs
ORDER BY tbl;
"@
    & $psql -h $dbInfo.host -p $dbInfo.port -U $dbInfo.user -d $TargetDb -c $verifySql
    Write-Host "[OK] Restore into '$TargetDb' completed cleanly." -ForegroundColor Green
} finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
