<#
.SYNOPSIS
    Stops and removes BharatTraq Windows Service / Scheduled Task registration.
    Optionally removes the Windows Firewall rule (-RemoveFirewall).
    NEVER deletes .env, PostgreSQL databases, logs, backups, l2_io, or output files.
#>
[CmdletBinding()]
param(
    [switch]$RemoveFirewall
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "_common.ps1")

if (-not (Test-IsAdministrator)) {
    Write-Error "uninstall.ps1 must be run from an elevated Administrator PowerShell prompt."
    exit 1
}

& (Join-Path $PSScriptRoot "stop.ps1")

$nssmExe = Find-NssmExe
$winswExe = Find-WinSwExe

$winSvc = Get-Service -Name $Script:BharatTraqServiceName -ErrorAction SilentlyContinue
if ($winSvc) {
    if ($nssmExe) {
        & $nssmExe remove $Script:BharatTraqServiceName confirm
    } elseif ($winswExe) {
        & $winswExe uninstall
    } else {
        sc.exe delete $Script:BharatTraqServiceName | Out-Null
    }
    Write-Host "[OK] Removed Windows Service '$($Script:BharatTraqServiceName)'." -ForegroundColor Green
}

$schedTask = Get-ScheduledTask -TaskName $Script:BharatTraqServiceName -ErrorAction SilentlyContinue
if ($schedTask) {
    Unregister-ScheduledTask -TaskName $Script:BharatTraqServiceName -Confirm:$false
    Write-Host "[OK] Removed Scheduled Task '$($Script:BharatTraqServiceName)'." -ForegroundColor Green
}

if ($RemoveFirewall) {
    & (Join-Path $PSScriptRoot "configure-firewall.ps1") -Remove
}

Write-Host "[OK] Uninstall completed. Database records, .env, logs, backups, and l2_io files were preserved." -ForegroundColor Green
