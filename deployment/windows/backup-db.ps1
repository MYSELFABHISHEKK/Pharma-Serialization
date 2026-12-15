<#
.SYNOPSIS
    Creates a verified PostgreSQL custom-format backup (.dump) in backups\ using pg_dump.exe.
    Reads DATABASE_URL from .env without hardcoding or logging passwords.
#>
[CmdletBinding()]
param(
    [string]$OutputDir = ""
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "_common.ps1")

$repoRoot = Get-BharatTraqRoot
$envMap = Read-DotEnv -EnvPath (Join-Path $repoRoot ".env")
$pgBin = Find-PostgresBinDir -EnvMap $envMap
if (-not $pgBin) {
    Write-Error "pg_dump.exe / pg_restore.exe not found. Install PostgreSQL for Windows or set PG_BIN_DIR in .env."
    exit 1
}

$pythonExe = Resolve-PythonExe -RepoRoot $repoRoot
if (-not $pythonExe) {
    Write-Error "Python executable not found."
    exit 1
}

if ([string]::IsNullOrWhiteSpace($OutputDir)) {
    $backupRel = if ($envMap["BACKUP_DIR"]) { $envMap["BACKUP_DIR"] } else { "backups" }
    $OutputDir = if ([IO.Path]::IsPathRooted($backupRel)) { $backupRel } else { Join-Path $repoRoot $backupRel }
}
New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null

# Parse DATABASE_URL safely via Python urllib
$dbUrl = $envMap["DATABASE_URL"]
if ([string]::IsNullOrWhiteSpace($dbUrl)) {
    Write-Error "DATABASE_URL is not set in .env."
    exit 1
}
$parsedJson = & $pythonExe -c "import json, sys, urllib.parse as u; p = u.urlparse(sys.argv[1]); print(json.dumps({'user': u.unquote(p.username or 'postgres'), 'password': u.unquote(p.password or ''), 'host': p.hostname or '127.0.0.1', 'port': str(p.port or 5432), 'db': (p.path or '/bt_sn_db').lstrip('/')}))" $dbUrl
$dbInfo = $parsedJson | ConvertFrom-Json

$ts = Get-Date -Format "yyyyMMdd_HHmmss"
$dumpPath = Join-Path $OutputDir "bharattraq_backup_$ts.dump"
$pgDump = Join-Path $pgBin "pg_dump.exe"
$pgRestore = Join-Path $pgBin "pg_restore.exe"

$env:PGPASSWORD = $dbInfo.password
try {
    Write-Host "Creating custom-format PostgreSQL backup -> $dumpPath ..." -ForegroundColor Cyan
    & $pgDump -h $dbInfo.host -p $dbInfo.port -U $dbInfo.user -d $dbInfo.db -Fc --no-owner --no-acl -f $dumpPath
    if ($LASTEXITCODE -ne 0) { throw "pg_dump exited with code $LASTEXITCODE" }

    & $pgRestore --list $dumpPath | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "pg_restore --list verification failed" }

    $sizeMb = [Math]::Round((Get-Item $dumpPath).Length / 1MB, 2)
    Write-Host "[OK] Backup created and verified: $dumpPath ($sizeMb MB)" -ForegroundColor Green
} finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
