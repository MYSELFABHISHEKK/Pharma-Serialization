<#
.SYNOPSIS
    Validates Python, PostgreSQL, .env, directories, port, and database connectivity
    for native Windows Server 2022 deployment of BharatTraq.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "_common.ps1")

$repoRoot = Get-BharatTraqRoot
$envPath = Join-Path $repoRoot ".env"
$envMap = Read-DotEnv -EnvPath $envPath
$issues = 0

Write-Host "=== BharatTraq Windows Environment Check ===" -ForegroundColor Cyan
Write-Host "Repository Root : $repoRoot"

# 1. OS Check
$osInfo = Get-CimInstance Win32_OperatingSystem
Write-Host "Operating System: $($osInfo.Caption) ($($osInfo.Version))"

# 2. Python Check
$pythonExe = Resolve-PythonExe -RepoRoot $repoRoot
if ($pythonExe) {
    $pyVer = & $pythonExe --version 2>&1
    Write-Host "[OK] Python      : $pyVer ($pythonExe)" -ForegroundColor Green
    $pkgCheck = & $pythonExe -c "import fastapi, uvicorn, sqlalchemy, psycopg, pydantic_settings; print('OK')" 2>&1
    if ($LASTEXITCODE -eq 0 -and "$pkgCheck" -match "OK") {
        Write-Host "[OK] Dependencies: Core FastAPI/Uvicorn/SQLAlchemy/psycopg packages available" -ForegroundColor Green
    } else {
        Write-Host "[WARN] Dependencies missing or incomplete: $pkgCheck" -ForegroundColor Yellow
        $issues++
    }
} else {
    Write-Host "[FAIL] Python not found (.venv or PATH)." -ForegroundColor Red
    $issues++
}

# 3. .env Validation
if (Test-Path $envPath) {
    Write-Host "[OK] Config file : $envPath found" -ForegroundColor Green
    $appHost = if ($envMap["HOST"]) { $envMap["HOST"] } else { "0.0.0.0" }
    $appPort = if ($envMap["PORT"]) { [int]$envMap["PORT"] } else { 8000 }
    Write-Host "     Bind Address: ${appHost}:${appPort}"
    if ($envMap["DATABASE_URL"] -and $envMap["DATABASE_URL"] -match "CHANGE_ME_") {
        Write-Host "[WARN] .env contains placeholder CHANGE_ME_ in DATABASE_URL" -ForegroundColor Yellow
        $issues++
    }
    if ($envMap["API_KEY"] -and $envMap["API_KEY"] -match "CHANGE_ME_") {
        Write-Host "[WARN] .env contains placeholder CHANGE_ME_ in API_KEY" -ForegroundColor Yellow
        $issues++
    }
} else {
    Write-Host "[WARN] .env not found at $envPath (copy from deployment\windows\.env.example)" -ForegroundColor Yellow
    $appPort = 8000
    $issues++
}

# 4. PostgreSQL Service & CLI Tools
$pgSvc = Find-PostgresService -EnvMap $envMap
if ($pgSvc) {
    $color = if ($pgSvc.Status -eq "Running") { "Green" } else { "Red" }
    Write-Host "[INFO] PostgreSQL Service: $($pgSvc.Name) -> Status=$($pgSvc.Status), StartType=$($pgSvc.StartType)" -ForegroundColor $color
    if ($pgSvc.Status -ne "Running") { $issues++ }
} else {
    Write-Host "[WARN] No PostgreSQL Windows service matched 'postgresql*'." -ForegroundColor Yellow
    $issues++
}

$pgBin = Find-PostgresBinDir -EnvMap $envMap
if ($pgBin) {
    Write-Host "[OK] PostgreSQL CLI: $pgBin" -ForegroundColor Green
} else {
    Write-Host "[WARN] psql.exe / pg_restore.exe not found in PATH or C:\Program Files\PostgreSQL\*\bin" -ForegroundColor Yellow
}

# 5. Database Connectivity Check via SQLAlchemy (no credentials logged)
if ($pythonExe) {
    Push-Location $repoRoot
    try {
        $dbProbe = & $pythonExe -c "from sqlalchemy import text; from app.core.database import engine; c = engine.connect(); c.execute(text('SELECT 1')); c.close(); print('DB_OK')" 2>&1
        if ($LASTEXITCODE -eq 0 -and ($dbProbe -join "`n") -match "DB_OK") {
            Write-Host "[OK] Database    : Connected via DATABASE_URL (SELECT 1 succeeded)" -ForegroundColor Green
        } else {
            Write-Host "[FAIL] Database  : Connection failed. Verify PostgreSQL service and DATABASE_URL in .env." -ForegroundColor Red
            $issues++
        }
    } finally {
        Pop-Location
    }
}

# 6. Port & Service Wrapper Inspection
$portBusy = Test-LocalPortListening -Port $appPort
if ($portBusy) {
    Write-Host "[INFO] Port $appPort : Currently listening" -ForegroundColor Cyan
} else {
    Write-Host "[OK] Port $appPort   : Free and ready to bind" -ForegroundColor Green
}

$nssmExe = Find-NssmExe
$winswExe = Find-WinSwExe
if ($nssmExe) {
    Write-Host "[OK] Service Tool: NSSM detected ($nssmExe)" -ForegroundColor Green
} elseif ($winswExe) {
    Write-Host "[OK] Service Tool: WinSW detected ($winswExe)" -ForegroundColor Green
} else {
    Write-Host "[INFO] Service Tool: Neither NSSM nor WinSW present; Windows Scheduled Task (SYSTEM at startup) fallback supported." -ForegroundColor Cyan
}

# 7. Detected LAN IP
$lanIp = Get-PrimaryLanIPv4
if ($lanIp) {
    Write-Host "[INFO] Server LAN URL candidate: http://${lanIp}:${appPort}" -ForegroundColor Cyan
}

if ($issues -gt 0) {
    Write-Host "Environment check completed with $issues issue(s) to resolve." -ForegroundColor Yellow
    exit 1
}

Write-Host "Environment check PASSED cleanly." -ForegroundColor Green
exit 0
