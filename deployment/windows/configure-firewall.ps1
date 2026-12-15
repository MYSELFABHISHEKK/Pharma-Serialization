<#
.SYNOPSIS
    Configures or removes the Windows Defender Firewall inbound rule for BharatTraq.
    Allows inbound TCP traffic ONLY on the configured application port (never PostgreSQL 5432),
    scoped to Private/Domain profiles and LocalSubnet (or a custom LAN CIDR).
#>
[CmdletBinding()]
param(
    [int]$Port = 0,
    [string]$RuleName = "BharatTraq-Web-LAN",
    [string]$RemoteSubnet = "LocalSubnet",
    [switch]$Remove
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "_common.ps1")

if (-not (Test-IsAdministrator)) {
    Write-Error "Administrator privileges are required to modify Windows Firewall rules. Re-run PowerShell as Administrator."
    exit 1
}

if ($Remove) {
    $existing = Get-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue
    if ($existing) {
        Remove-NetFirewallRule -DisplayName $RuleName
        Write-Host "[OK] Removed Windows Firewall rule '$RuleName'." -ForegroundColor Green
    } else {
        Write-Host "[INFO] Firewall rule '$RuleName' was not present." -ForegroundColor Cyan
    }
    exit 0
}

$repoRoot = Get-BharatTraqRoot
$envMap = Read-DotEnv -EnvPath (Join-Path $repoRoot ".env")
if ($Port -le 0) {
    $Port = if ($envMap["PORT"]) { [int]$envMap["PORT"] } else { 8000 }
}

# Remove older rule with same name before recreating cleanly (idempotent)
$existingRule = Get-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue
if ($existingRule) {
    Remove-NetFirewallRule -DisplayName $RuleName
}

New-NetFirewallRule `
    -DisplayName $RuleName `
    -Description "Allows LAN browser access to BharatTraq FastAPI/Uvicorn web portal on TCP port $Port." `
    -Direction Inbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort $Port `
    -RemoteAddress $RemoteSubnet `
    -Profile Private,Domain `
    -Enabled True | Out-Null

Write-Host "[OK] Configured Windows Firewall rule '$RuleName':" -ForegroundColor Green
Write-Host "     Protocol=TCP, LocalPort=$Port, RemoteAddress=$RemoteSubnet, Profile=Private,Domain"
Write-Host "     (PostgreSQL port 5432 remains unexposed by this rule.)"
