# Shared helpers for BharatTraq Native Windows Server 2022 scripts

$Script:BharatTraqServiceName = "BharatTraqService"
$Script:BharatTraqFirewallRule = "BharatTraq-Web-LAN"

function Get-BharatTraqRoot {
    return (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
}

function Read-DotEnv {
    param([string]$EnvPath)
    $map = @{}
    if (-not (Test-Path $EnvPath)) {
        return $map
    }
    foreach ($line in (Get-Content -Path $EnvPath -Encoding UTF8)) {
        $trimmed = $line.Trim()
        if ([string]::IsNullOrWhiteSpace($trimmed) -or $trimmed.StartsWith("#")) {
            continue
        }
        $idx = $trimmed.IndexOf("=")
        if ($idx -gt 0) {
            $k = $trimmed.Substring(0, $idx).Trim()
            $v = $trimmed.Substring($idx + 1).Trim()
            if (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'"))) {
                $v = $v.Substring(1, $v.Length - 2)
            }
            $map[$k] = $v
        }
    }
    return $map
}

function Resolve-PythonExe {
    param([string]$RepoRoot)
    $venvPy = Join-Path $RepoRoot ".venv\Scripts\python.exe"
    if (Test-Path $venvPy) {
        return $venvPy
    }
    $cmd = Get-Command python -ErrorAction SilentlyContinue
    if ($cmd) {
        return $cmd.Source
    }
    return $null
}

function Find-PostgresBinDir {
    param([hashtable]$EnvMap)
    if ($EnvMap.ContainsKey("PG_BIN_DIR") -and -not [string]::IsNullOrWhiteSpace($EnvMap["PG_BIN_DIR"])) {
        if (Test-Path (Join-Path $EnvMap["PG_BIN_DIR"] "psql.exe")) {
            return $EnvMap["PG_BIN_DIR"]
        }
    }
    $psqlCmd = Get-Command psql.exe -ErrorAction SilentlyContinue
    if ($psqlCmd) {
        return (Split-Path -Parent $psqlCmd.Source)
    }
    $candidates = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending
    if ($candidates) {
        return (Split-Path -Parent $candidates[0].FullName)
    }
    return $null
}

function Find-PostgresService {
    param([hashtable]$EnvMap)
    if ($EnvMap.ContainsKey("PG_SERVICE_NAME") -and -not [string]::IsNullOrWhiteSpace($EnvMap["PG_SERVICE_NAME"])) {
        $svc = Get-Service -Name $EnvMap["PG_SERVICE_NAME"] -ErrorAction SilentlyContinue
        if ($svc) { return $svc }
    }
    return (Get-Service -Name "postgresql*" -ErrorAction SilentlyContinue | Select-Object -First 1)
}

function Find-NssmExe {
    $localNssm = Join-Path $PSScriptRoot "tools\nssm.exe"
    if (Test-Path $localNssm) { return $localNssm }
    $cmd = Get-Command nssm.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

function Find-WinSwExe {
    $localWinSw = Join-Path $PSScriptRoot "tools\BharatTraqService.exe"
    if (Test-Path $localWinSw) { return $localWinSw }
    $altWinSw = Join-Path $PSScriptRoot "tools\winsw.exe"
    if (Test-Path $altWinSw) { return $altWinSw }
    $cmd = Get-Command winsw.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

function Test-IsAdministrator {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Get-PrimaryLanIPv4 {
    try {
        $all = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object { $_.IPAddress -ne "127.0.0.1" -and $_.IPAddress -notlike "169.254.*" -and $_.PrefixOrigin -ne "WellKnown" }
        $physical = $all | Where-Object { $_.InterfaceAlias -notmatch "vEthernet|Loopback|WSL|Virtual|VMware|VirtualBox" } |
            Select-Object -ExpandProperty IPAddress -First 1
        if ($physical) { return $physical }
        $anyIp = $all | Select-Object -ExpandProperty IPAddress -First 1
        if ($anyIp) { return $anyIp }
    } catch {}
    return $null
}

function Test-LocalPortListening {
    param([int]$Port)
    try {
        $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($conn) { return $true }
    } catch {}
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
        $ok = $iar.AsyncWaitHandle.WaitOne(300, $false)
        if ($ok -and $client.Connected) {
            $client.EndConnect($iar)
            return $true
        }
    } catch {
    } finally {
        $client.Close()
    }
    return $false
}
