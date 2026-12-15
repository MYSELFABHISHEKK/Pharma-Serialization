<#
.SYNOPSIS
    Starts BharatTraq service cleanly, verifies single-instance port binding,
    ensures PostgreSQL is running, and checks /api/v1/health.
#>
[CmdletBinding()]
param(
    [switch]$Foreground
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "_common.ps1")

$repoRoot = Get-BharatTraqRoot
$envMap = Read-DotEnv -EnvPath (Join-Path $repoRoot ".env")
$appHost = if ($envMap["HOST"]) { $envMap["HOST"] } else { "0.0.0.0" }
$appPort = if ($envMap["PORT"]) { [int]$envMap["PORT"] } else { 8000 }
$pythonExe = Resolve-PythonExe -RepoRoot $repoRoot

if (-not $pythonExe) {
    Write-Error "Python executable not found."
    exit 1
}

# 1. Ensure PostgreSQL is running
$pgSvc = Find-PostgresService -EnvMap $envMap
if ($pgSvc -and $pgSvc.Status -ne "Running") {
    Write-Host "Starting PostgreSQL service ($($pgSvc.Name))..." -ForegroundColor Cyan
    Start-Service -Name $pgSvc.Name
}

# 2. Prevent running multiple instances on the same port
if (Test-LocalPortListening -Port $appPort) {
    Write-Host "[INFO] Port $appPort is already listening; checking health..." -ForegroundColor Cyan
    try {
        $resp = Invoke-RestMethod -Uri "http://127.0.0.1:${appPort}/api/v1/health" -TimeoutSec 5
        Write-Host "[OK] BharatTraq is already running and healthy: $($resp | ConvertTo-Json -Compress)" -ForegroundColor Green
        exit 0
    } catch {
        Write-Error "Port $appPort is occupied by another process that is not responding to /api/v1/health. Free the port or change PORT in .env."
        exit 1
    }
}

$runnerScript = Join-Path $PSScriptRoot "run_server.py"

if ($Foreground) {
    Write-Host "Starting BharatTraq in foreground on ${appHost}:${appPort}..." -ForegroundColor Cyan
    & $pythonExe $runnerScript
    exit $LASTEXITCODE
}

# 3. Start registered Windows Service or Scheduled Task, or background process fallback
$winSvc = Get-Service -Name $Script:BharatTraqServiceName -ErrorAction SilentlyContinue
$schedTask = Get-ScheduledTask -TaskName $Script:BharatTraqServiceName -ErrorAction SilentlyContinue

if ($winSvc) {
    Write-Host "Starting Windows Service '$($Script:BharatTraqServiceName)'..." -ForegroundColor Cyan
    Start-Service -Name $Script:BharatTraqServiceName
} elseif ($schedTask) {
    Write-Host "Starting Scheduled Task '$($Script:BharatTraqServiceName)'..." -ForegroundColor Cyan
    Start-ScheduledTask -TaskName $Script:BharatTraqServiceName
} else {
    Write-Host "No service registered yet; launching detached background server process..." -ForegroundColor Yellow
    $logDir = Join-Path $repoRoot (if ($envMap["LOG_DIR"]) { $envMap["LOG_DIR"] } else { "logs" })
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
    Start-Process -FilePath $pythonExe -ArgumentList "`"$runnerScript`"" -WorkingDirectory $repoRoot -WindowStyle Hidden
}

# 4. Wait for HTTP health check
$healthy = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    try {
        $health = Invoke-RestMethod -Uri "http://127.0.0.1:${appPort}/api/v1/health" -TimeoutSec 3
        if ($health.status -eq "healthy") {
            $healthy = $true
            break
        }
    } catch {}
}

if (-not $healthy) {
    $logDir = Join-Path $repoRoot (if ($envMap["LOG_DIR"]) { $envMap["LOG_DIR"] } else { "logs" })
    Write-Error "BharatTraq failed to respond on http://127.0.0.1:${appPort}/api/v1/health within 30s. Check logs in $logDir"
    exit 1
}

$lanIp = Get-PrimaryLanIPv4
Write-Host "[OK] BharatTraq is RUNNING and HEALTHY (database=$($health.database), latency=$($health.latency_ms)ms)." -ForegroundColor Green
Write-Host "     Local URL : http://127.0.0.1:${appPort}"
if ($lanIp) {
    Write-Host "     LAN URL   : http://${lanIp}:${appPort}" -ForegroundColor Cyan
} elseif ($envMap["SERVER_IP"]) {
    Write-Host "     LAN URL   : http://$($envMap['SERVER_IP']):${appPort}" -ForegroundColor Cyan
}
