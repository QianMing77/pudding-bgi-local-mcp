param(
    [Parameter(Mandatory = $true)][string]$Action,
    [string]$PayloadFile = ''
)

# BGI MCP helper: read-only probes plus official process launch helpers.
# ASCII-only source so Windows PowerShell 5.1 parses it regardless of BOM.

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
$OutputEncoding = [System.Text.Encoding]::UTF8

function Read-Payload {
    if ([string]::IsNullOrWhiteSpace($PayloadFile)) { return @{} }
    if (-not (Test-Path -LiteralPath $PayloadFile)) { return @{} }
    $raw = Get-Content -LiteralPath $PayloadFile -Raw -Encoding UTF8
    if ([string]::IsNullOrWhiteSpace($raw)) { return @{} }
    return ($raw | ConvertFrom-Json)
}

function Emit($obj) {
    $obj | ConvertTo-Json -Depth 8 -Compress
}

function Get-WtsState {
    if (-not ('BgiMcpWts' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class BgiMcpWts {
    [DllImport("wtsapi32.dll", SetLastError = true)]
    public static extern bool WTSIsChildSessionsEnabled(out bool pbEnabled);
    [DllImport("wtsapi32.dll", SetLastError = true)]
    public static extern bool WTSGetChildSessionId(out uint pSessionId);
}
'@
    }
    $enabled = $false
    $okEnabled = [BgiMcpWts]::WTSIsChildSessionsEnabled([ref]$enabled)
    $sid = [uint32]0
    $okSid = [BgiMcpWts]::WTSGetChildSessionId([ref]$sid)
    $valid = $false
    if ($okSid -and $sid -ne [uint32]4294967295 -and $sid -ne [uint32]0) { $valid = $true }
    return @{
        enabled         = [bool]$enabled
        enabledCallOk   = [bool]$okEnabled
        childSessionId  = $(if ($valid) { [int]$sid } else { $null })
        childSessionRaw = [uint32]$sid
        childCallOk     = [bool]$okSid
    }
}

function Get-ProcList {
    $rows = @()
    $procs = Get-CimInstance Win32_Process -Filter "Name='BetterGI.exe' OR Name='YuanShen.exe' OR Name='GenshinImpact.exe'" -ErrorAction SilentlyContinue
    foreach ($p in @($procs)) {
        if ($null -eq $p) { continue }
        $rows += [ordered]@{
            name      = [string]$p.Name
            pid       = [int]$p.ProcessId
            sessionId = [int]$p.SessionId
            exe       = [string]$p.ExecutablePath
            cmd       = [string]$p.CommandLine
        }
    }
    return $rows
}

function Get-ExeVersion([string]$exe) {
    if ([string]::IsNullOrWhiteSpace($exe)) { return $null }
    if (-not (Test-Path -LiteralPath $exe)) { return $null }
    try {
        $vi = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($exe)
        return [ordered]@{
            fileVersion    = [string]$vi.FileVersion
            productVersion = [string]$vi.ProductVersion
        }
    } catch { return $null }
}

function Do-Status {
    $payload = Read-Payload
    $wts = Get-WtsState
    $procs = Get-ProcList
    $currentSession = [int](Get-Process -Id $PID).SessionId

    $bgi = @($procs | Where-Object { $_.name -ieq 'BetterGI.exe' })
    $game = @($procs | Where-Object { $_.name -ieq 'YuanShen.exe' -or $_.name -ieq 'GenshinImpact.exe' })

    $exe = $null
    if ($bgi.Count -gt 0) { $exe = $bgi[0].exe }
    if ([string]::IsNullOrWhiteSpace($exe)) { $exe = [string]$payload.bgiExe }

    $isAdmin = $false
    try {
        $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
        $isAdmin = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    } catch { }

    $result = [ordered]@{
        currentSessionId = $currentSession
        isAdmin          = $isAdmin
        wts              = $wts
        bgiProcesses     = $bgi
        gameProcesses    = $game
        bgiExe           = $exe
        version          = (Get-ExeVersion $exe)
    }
    Emit $result
}

function Do-Discover {
    $candidates = @()
    $roots = @(
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )
    foreach ($r in $roots) {
        $items = Get-ItemProperty -Path $r -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match 'BetterGI' }
        foreach ($it in @($items)) {
            if ($null -eq $it) { continue }
            if ($it.InstallLocation) { $candidates += [string]$it.InstallLocation }
            if ($it.DisplayIcon) {
                $icon = ([string]$it.DisplayIcon) -replace ',\s*-?\d+$', ''
                if ($icon) { $candidates += (Split-Path -Parent $icon) }
            }
        }
    }
    foreach ($p in @(Get-ProcList)) {
        if ($p.name -ieq 'BetterGI.exe' -and $p.exe) { $candidates += (Split-Path -Parent $p.exe) }
    }
    $found = $null
    $foundExe = $null
    foreach ($c in ($candidates | Select-Object -Unique)) {
        if ([string]::IsNullOrWhiteSpace($c)) { continue }
        $exePath = Join-Path $c 'BetterGI.exe'
        if (Test-Path -LiteralPath $exePath) {
            $found = $c
            $foundExe = $exePath
            break
        }
    }
    Emit ([ordered]@{ bgiHome = $found; exe = $foundExe })
}

function Do-LaunchInSession {
    $payload = Read-Payload
    $sessionId = [int]$payload.sessionId
    $exe = [string]$payload.exe
    $workDir = [string]$payload.workDir
    $argList = @()
    if ($payload.args) { $argList = @($payload.args | ForEach-Object { [string]$_ }) }
    if ($sessionId -le 0) { throw 'sessionId must be a positive integer' }
    if ([string]::IsNullOrWhiteSpace($exe) -or -not (Test-Path -LiteralPath $exe)) { throw ('exe not found: ' + $exe) }

    $quoted = @()
    foreach ($a in $argList) {
        if ($a -match '[\s"]') { $quoted += ('"' + ($a -replace '"', '\"') + '"') } else { $quoted += $a }
    }
    $argLine = ($quoted -join ' ')

    $svc = New-Object -ComObject Schedule.Service
    $svc.Connect()
    $rootFolder = $svc.GetFolder('\')
    $name = 'BGI-MCP-Temp-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
    $td = $svc.NewTask(0)
    $td.RegistrationInfo.Description = 'BGI MCP temporary launch'
    $td.Principal.LogonType = 3
    $td.Principal.RunLevel = 1
    $td.Settings.AllowDemandStart = $true
    $td.Settings.StartWhenAvailable = $true
    $td.Settings.Enabled = $true
    $td.Settings.Hidden = $true
    $td.Settings.ExecutionTimeLimit = 'PT0S'
    $act = $td.Actions.Create(0)
    $act.Path = $exe
    $act.Arguments = $argLine
    if (-not [string]::IsNullOrWhiteSpace($workDir)) { $act.WorkingDirectory = $workDir }

    try {
        $rootFolder.RegisterTaskDefinition($name, $td, 2, $null, $null, 3) | Out-Null
        $reg = $rootFolder.GetTask($name)
        $reg.RunEx($null, 4, $sessionId, $null) | Out-Null
        Emit ([ordered]@{ started = $true; sessionId = $sessionId; task = $name; exe = $exe; arguments = $argLine })
    } finally {
        try { $rootFolder.DeleteTask($name, 0) } catch { }
    }
}

function Do-Stop {
    $payload = Read-Payload
    $names = @()
    if ($payload.names) { $names = @($payload.names | ForEach-Object { [string]$_ }) }
    $sessionId = -1
    if ($null -ne $payload.sessionId) { $sessionId = [int]$payload.sessionId }
    $graceful = 5
    if ($null -ne $payload.gracefulSeconds) { $graceful = [int]$payload.gracefulSeconds }

    $stopped = @()
    $failed = @()
    $procs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $names -contains $_.Name }
    foreach ($p in @($procs)) {
        if ($null -eq $p) { continue }
        if ($sessionId -ge 0 -and [int]$p.SessionId -ne $sessionId) { continue }
        $procId = [int]$p.ProcessId
        try {
            $gp = Get-Process -Id $procId -ErrorAction Stop
            [void]$gp.CloseMainWindow()
            $deadline = (Get-Date).AddSeconds($graceful)
            while (-not $gp.HasExited -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 300 }
            if (-not $gp.HasExited) { Stop-Process -Id $procId -Force -ErrorAction Stop }
            $stopped += [ordered]@{ name = [string]$p.Name; pid = $procId; sessionId = [int]$p.SessionId }
        } catch {
            $failed += [ordered]@{ name = [string]$p.Name; pid = $procId; sessionId = [int]$p.SessionId; error = [string]$_.Exception.Message }
        }
    }
    Emit ([ordered]@{ stopped = $stopped; failed = $failed })
}

try {
    switch ($Action.ToLowerInvariant()) {
        'status' { Do-Status }
        'discover' { Do-Discover }
        'launch-in-session' { Do-LaunchInSession }
        'stop' { Do-Stop }
        default { throw ('unknown action: ' + $Action) }
    }
} catch {
    $msg = [string]$_.Exception.Message
    Emit ([ordered]@{ ok = $false; error = $msg })
    exit 1
}
