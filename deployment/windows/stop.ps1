<#
.SYNOPSIS
    Gracefully stops the BharatTraq service and ensures no stray Uvicorn/runner process holds the port.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "_common.ps1")

$repoRoot = Get-BharatTraqRoot
$envMap = Read-DotEnv -EnvPath (Join-Path $repoRoot ".env")
$appPort = if ($envMap["PORT"]) { [int]$envMap["PORT"] } else { 8000 }

$winSvc = Get-Service -Name $Script:BharatTraqServiceName -ErrorAction SilentlyContinue
if ($winSvc -and $winSvc.Status -ne "Stopped") {
    Write-Host "Stopping Windows Service '$($Script:BharatTraqServiceName)'..." -ForegroundColor Cyan
    Stop-Service -Name $Script:BharatTraqServiceName -Force
}

$schedTask = Get-ScheduledTask -TaskName $Script:BharatTraqServiceName -ErrorAction SilentlyContinue
if ($schedTask -and $schedTask.State -eq "Running") {
    Write-Host "Stopping Scheduled Task '$($Script:BharatTraqServiceName)'..." -ForegroundColor Cyan
    Stop-ScheduledTask -TaskName $Script:BharatTraqServiceName
}

# Clean up any direct/detached BharatTraq runner processes
$procs = Get-CimInstance Win32_Process -Filter "Name='python.exe' OR Name='pythonw.exe' OR Name='uvicorn.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and ($_.CommandLine -match "run_server\.py" -or $_.CommandLine -match "app\.main:app") }

foreach ($p in $procs) {
    Write-Host "Stopping BharatTraq process PID=$($p.ProcessId)..." -ForegroundColor Yellow
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
}

Start-Sleep -Milliseconds 500
if (Test-LocalPortListening -Port $appPort) {
    Write-Warning "Port $appPort is still listening (another non-BharatTraq process may be using it)."
} else {
    Write-Host "[OK] BharatTraq stopped cleanly and port $appPort is free." -ForegroundColor Green
}
