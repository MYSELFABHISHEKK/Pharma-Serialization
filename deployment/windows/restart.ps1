<#
.SYNOPSIS
    Restarts the BharatTraq Windows service cleanly and verifies health.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
& (Join-Path $PSScriptRoot "stop.ps1")
Start-Sleep -Seconds 1
& (Join-Path $PSScriptRoot "start.ps1")
