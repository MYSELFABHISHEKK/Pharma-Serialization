<#
.SYNOPSIS
    Idempotent Windows Server 2022 installer for BharatTraq.
    - Preserves existing .env and database data
    - Prepares persistent storage & log directories
    - Installs Python dependencies (supports offline -WheelDir)
    - Configures Windows Firewall (application port only)
    - Registers BharatTraq Windows Service (NSSM / WinSW if available, or SYSTEM Scheduled Task)
    - Starts service and prints LAN browser URL
#>
[CmdletBinding()]
param(
    [switch]$UseVenv,
    [string]$WheelDir = "",
    [int]$Port = 0,
    [string]$RemoteSubnet = "LocalSubnet",
    [switch]$SkipFirewall,
    [switch]$SkipStart
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "_common.ps1")

if (-not (Test-IsAdministrator)) {
    Write-Error "install.ps1 must be run from an elevated Administrator PowerShell prompt."
    exit 1
}

$repoRoot = Get-BharatTraqRoot
$envPath = Join-Path $repoRoot ".env"
$envTemplate = Join-Path $PSScriptRoot ".env.example"

Write-Host "=== Installing BharatTraq Native Windows Server 2022 Deployment ===" -ForegroundColor Cyan

# 1. Initialize .env only if missing (never overwrite existing config)
if (-not (Test-Path $envPath)) {
    Copy-Item -Path $envTemplate -Destination $envPath
    Write-Host "[CREATED] .env created from deployment\windows\.env.example" -ForegroundColor Yellow
    Write-Host "          Edit .env with your PostgreSQL credentials and API_KEY, then re-run install.ps1." -ForegroundColor Yellow
} else {
    Write-Host "[OK] Preserving existing .env configuration." -ForegroundColor Green
}

$envMap = Read-DotEnv -EnvPath $envPath
if ($Port -le 0) {
    $Port = if ($envMap["PORT"]) { [int]$envMap["PORT"] } else { 8000 }
}

# 2. Persistent directories
$dirs = @(
    "logs", "backups", "output",
    "l2_io\shared_folder", "l2_io\outbound", "l2_io\manual\outbound",
    "l2_io\manual\inbound", "l2_io\manual_uploads", "l2_io\sftp_drop",
    "l2_io\direct_api\outbound", "l2_io\callbacks"
)
foreach ($d in $dirs) {
    $full = Join-Path $repoRoot $d
    if (-not (Test-Path $full)) {
        New-Item -ItemType Directory -Path $full -Force | Out-Null
    }
}
Write-Host "[OK] Persistent directories verified." -ForegroundColor Green

# 3. Python environment & dependencies
$pythonExe = Resolve-PythonExe -RepoRoot $repoRoot
if (-not $pythonExe) {
    Write-Error "Python 3.11+ not found. Install Python 3.11+ on Windows Server and add it to PATH."
    exit 1
}

if ($UseVenv -and -not (Test-Path (Join-Path $repoRoot ".venv\Scripts\python.exe"))) {
    Write-Host "Creating Python virtual environment at .venv..." -ForegroundColor Cyan
    & $pythonExe -m venv (Join-Path $repoRoot ".venv")
    $pythonExe = Join-Path $repoRoot ".venv\Scripts\python.exe"
}

$reqFile = Join-Path $repoRoot "requirements.txt"
if (-not [string]::IsNullOrWhiteSpace($WheelDir)) {
    if (-not (Test-Path $WheelDir)) {
        Write-Error "Offline WheelDir not found: $WheelDir"
        exit 1
    }
    Write-Host "Installing Python packages offline from $WheelDir..." -ForegroundColor Cyan
    & $pythonExe -m pip install --no-index --find-links="$WheelDir" -r "$reqFile"
} else {
    $depCheck = & $pythonExe -c "import fastapi, uvicorn, sqlalchemy, psycopg, pydantic_settings, multipart, argon2; print('OK')" 2>&1
    if ($LASTEXITCODE -ne 0 -or "$depCheck" -notmatch "OK") {
        Write-Host "Installing Python dependencies from requirements.txt..." -ForegroundColor Cyan
        & $pythonExe -m pip install -r "$reqFile"
    } else {
        Write-Host "[OK] Required Python dependencies already installed ($pythonExe)." -ForegroundColor Green
    }
}

# 4. PostgreSQL Windows service check
$pgSvc = Find-PostgresService -EnvMap $envMap
if (-not $pgSvc) {
    Write-Warning "No PostgreSQL Windows service found. Install PostgreSQL for Windows before starting BharatTraq."
} elseif ($pgSvc.Status -ne "Running") {
    Write-Host "Starting PostgreSQL service ($($pgSvc.Name))..." -ForegroundColor Cyan
    Start-Service -Name $pgSvc.Name
}

# 5. Firewall configuration
if (-not $SkipFirewall) {
    & (Join-Path $PSScriptRoot "configure-firewall.ps1") -Port $Port -RemoteSubnet $RemoteSubnet
}

# 6. Service registration (stop existing instance first to avoid port conflicts)
& (Join-Path $PSScriptRoot "stop.ps1")

$runnerScript = Join-Path $PSScriptRoot "run_server.py"
$logsDir = Join-Path $repoRoot (if ($envMap["LOG_DIR"]) { $envMap["LOG_DIR"] } else { "logs" })
$nssmExe = Find-NssmExe
$winswExe = Find-WinSwExe

# Remove prior Scheduled Task / Service definitions cleanly before registering
$existingTask = Get-ScheduledTask -TaskName $Script:BharatTraqServiceName -ErrorAction SilentlyContinue
if ($existingTask) {
    Unregister-ScheduledTask -TaskName $Script:BharatTraqServiceName -Confirm:$false
}
$existingSvc = Get-Service -Name $Script:BharatTraqServiceName -ErrorAction SilentlyContinue
if ($existingSvc) {
    if ($nssmExe) { & $nssmExe remove $Script:BharatTraqServiceName confirm | Out-Null }
    elseif ($winswExe) { & $winswExe uninstall | Out-Null }
    else { sc.exe delete $Script:BharatTraqServiceName | Out-Null }
}

if ($nssmExe) {
    Write-Host "Registering Windows Service '$($Script:BharatTraqServiceName)' using NSSM..." -ForegroundColor Cyan
    & $nssmExe install $Script:BharatTraqServiceName $pythonExe "`"$runnerScript`""
    & $nssmExe set $Script:BharatTraqServiceName AppDirectory $repoRoot
    & $nssmExe set $Script:BharatTraqServiceName DisplayName "BharatTraq Pharmaceutical Serialization Server"
    & $nssmExe set $Script:BharatTraqServiceName Description "BharatTraq Level 3 FastAPI/Uvicorn Serialization Portal"
    & $nssmExe set $Script:BharatTraqServiceName Start SERVICE_AUTO_START
    & $nssmExe set $Script:BharatTraqServiceName AppStdout (Join-Path $logsDir "service-stdout.log")
    & $nssmExe set $Script:BharatTraqServiceName AppStderr (Join-Path $logsDir "service-stderr.log")
    & $nssmExe set $Script:BharatTraqServiceName AppRotateFiles 1
    & $nssmExe set $Script:BharatTraqServiceName AppRotateBytes 10485760
    & $nssmExe set $Script:BharatTraqServiceName AppRestartDelay 5000
    Write-Host "[OK] Registered true Windows Service via NSSM." -ForegroundColor Green
} elseif ($winswExe) {
    Write-Host "Registering Windows Service '$($Script:BharatTraqServiceName)' using WinSW..." -ForegroundColor Cyan
    $winswDir = Split-Path -Parent $winswExe
    $xmlPath = Join-Path $winswDir ([IO.Path]::GetFileNameWithoutExtension($winswExe) + ".xml")
    $xmlContent = @"
<service>
  <id>$($Script:BharatTraqServiceName)</id>
  <name>BharatTraq Pharmaceutical Serialization Server</name>
  <description>BharatTraq Level 3 FastAPI/Uvicorn Serialization Portal</description>
  <executable>$pythonExe</executable>
  <arguments>"$runnerScript"</arguments>
  <workingdirectory>$repoRoot</workingdirectory>
  <startmode>Automatic</startmode>
  <onfailure action="restart" delay="5 sec"/>
  <logpath>$logsDir</logpath>
  <log mode="roll-by-size">
    <sizeThreshold>10240</sizeThreshold>
    <keepFiles>8</keepFiles>
  </log>
</service>
"@
    Set-Content -Path $xmlPath -Value $xmlContent -Encoding UTF8
    & $winswExe install
    Write-Host "[OK] Registered true Windows Service via WinSW." -ForegroundColor Green
} else {
    Write-Host "NSSM/WinSW not found; registering native SYSTEM startup service via Windows Task Scheduler..." -ForegroundColor Cyan
    $action = New-ScheduledTaskAction -Execute $pythonExe -Argument "`"$runnerScript`"" -WorkingDirectory $repoRoot
    $trigger = New-ScheduledTaskTrigger -AtStartup
    $principal = New-ScheduledTaskPrincipal -UserId "NT AUTHORITY\SYSTEM" -LogonType ServiceAccount -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet `
        -AllowStartIfOnBatteries `
        -DontStopIfGoingOnBatteries `
        -StartWhenAvailable `
        -RestartCount 999 `
        -RestartInterval (New-TimeSpan -Minutes 1) `
        -ExecutionTimeLimit ([TimeSpan]::Zero) `
        -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName $Script:BharatTraqServiceName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description "BharatTraq Native Windows Background Service (Auto-Start & Auto-Restart)" | Out-Null
    Write-Host "[OK] Registered SYSTEM startup task '$($Script:BharatTraqServiceName)'." -ForegroundColor Green
}

if (-not $SkipStart) {
    if ($envMap["DATABASE_URL"] -match "CHANGE_ME_" -or $envMap["API_KEY"] -match "CHANGE_ME_") {
        Write-Warning ".env still contains CHANGE_ME_ placeholder values. Skipping automatic start until .env is updated."
        exit 0
    }
    & (Join-Path $PSScriptRoot "start.ps1")
} else {
    Write-Host "Installation complete (-SkipStart set). Run .\deployment\windows\start.ps1 when ready." -ForegroundColor Cyan
}
