param(
    [int]$SessionId = -1,
    [string]$LogPath = '',
    [string]$OutFile = '',
    [switch]$InSession
)

# ASCII-only source so Windows PowerShell 5.1 parses it regardless of BOM.
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

function Ensure-Native {
    if ('BgiMcpPreflightNative' -as [type]) { return }
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class BgiMcpPreflightNative {
    [DllImport("wtsapi32.dll", SetLastError = true)]
    public static extern bool WTSIsChildSessionsEnabled(out bool pbEnabled);
    [DllImport("wtsapi32.dll", SetLastError = true)]
    public static extern bool WTSGetChildSessionId(out uint pSessionId);

    [StructLayout(LayoutKind.Sequential)]
    public struct MEMORYSTATUSEX {
        public uint dwLength;
        public uint dwMemoryLoad;
        public ulong ullTotalPhys, ullAvailPhys, ullTotalPageFile, ullAvailPageFile;
        public ulong ullTotalVirtual, ullAvailVirtual, ullAvailExtendedVirtual;
    }
    [DllImport("kernel32.dll")] public static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lp);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT r);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
'@
}

function Read-Slice([System.IO.FileStream]$fs, [long]$offset, [int]$max) {
    $pos = [Math]::Max([long]0, $offset)
    $fs.Seek($pos, [System.IO.SeekOrigin]::Begin) | Out-Null
    $buf = New-Object byte[] $max
    $n = $fs.Read($buf, 0, $max)
    return [System.Text.Encoding]::UTF8.GetString($buf, 0, $n)
}

function Invoke-Collect([int]$TargetSession, [string]$LogFile) {
    Ensure-Native
    $enabled = $false
    $okEn = [BgiMcpPreflightNative]::WTSIsChildSessionsEnabled([ref]$enabled)
    $sidRaw = [uint32]0
    $okSid = [BgiMcpPreflightNative]::WTSGetChildSessionId([ref]$sidRaw)
    $childId = $null
    if ($okSid -and $sidRaw -ne [uint32]0 -and $sidRaw -ne [uint32]4294967295) { $childId = [int]$sidRaw }
    $wts = [ordered]@{ enabled = [bool]($okEn -and $enabled); childSessionId = $childId }

    $m = New-Object BgiMcpPreflightNative+MEMORYSTATUSEX
    $m.dwLength = [uint32][System.Runtime.InteropServices.Marshal]::SizeOf($m)
    [void][BgiMcpPreflightNative]::GlobalMemoryStatusEx([ref]$m)
    $mem = [ordered]@{
        freeCommitGB = [math]::Round($m.ullAvailPageFile / 1073741824.0, 2)
        commitLimitGB = [math]::Round($m.ullTotalPageFile / 1073741824.0, 2)
        freePhysMB = [long][math]::Floor($m.ullAvailPhys / 1048576.0)
    }

    $rawRows = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
        $_.Name -in @('BetterGI.exe', 'YuanShen.exe', 'GenshinImpact.exe', 'OpenWith.exe', 'CredentialUIBroker.exe')
    }
    $bgi = @()
    $games = @()
    $dialogs = @()
    foreach ($p in @($rawRows)) {
        if ($null -eq $p) { continue }
        $row = [ordered]@{
            name = [string]$p.Name
            pid = [int]$p.ProcessId
            sessionId = [int]$p.SessionId
            exe = [string]$p.ExecutablePath
            cmd = [string]$p.CommandLine
        }
        if ($row.name -eq 'BetterGI.exe') { $bgi += $row }
        elseif ($row.name -in @('YuanShen.exe', 'GenshinImpact.exe')) { $games += $row }
        elseif ($row.sessionId -eq $TargetSession) {
            $dialogs += [ordered]@{ name = $row.name; pid = $row.pid; sessionId = $row.sessionId }
        }
    }

    $gamePids = @($games | Where-Object { $_.sessionId -eq $TargetSession } | ForEach-Object { [uint32]$_.pid })
    $gameWindow = [ordered]@{
        found = $false; hwnd = [long]0; minimized = $false
        width = 0; height = 0; isForeground = $false; foregroundProcess = $null
    }
    $fg = [BgiMcpPreflightNative]::GetForegroundWindow()
    $fgPid = [uint32]0
    [void][BgiMcpPreflightNative]::GetWindowThreadProcessId($fg, [ref]$fgPid)
    try { $gameWindow.foregroundProcess = [string](Get-Process -Id $fgPid -ErrorAction Stop).ProcessName } catch { }
    if ($gamePids.Count -gt 0 -and $TargetSession -eq [Diagnostics.Process]::GetCurrentProcess().SessionId) {
        $cb = [BgiMcpPreflightNative+EnumWindowsProc]{
            param($h, $l)
            $wpid = [uint32]0
            [void][BgiMcpPreflightNative]::GetWindowThreadProcessId($h, [ref]$wpid)
            if ($gamePids -contains $wpid) {
                $cls = New-Object System.Text.StringBuilder 128
                [void][BgiMcpPreflightNative]::GetClassName($h, $cls, 128)
                if ($cls.ToString() -eq 'UnityWndClass') {
                    $r = New-Object BgiMcpPreflightNative+RECT
                    [void][BgiMcpPreflightNative]::GetClientRect($h, [ref]$r)
                    $area = $r.Right * $r.Bottom
                    if ($area -gt $script:bestAreaVal) { $script:bestAreaVal = $area; $script:chosenHwnd = $h }
                }
            }
            return $true
        }
        $script:bestAreaVal = -1
        $script:chosenHwnd = [IntPtr]::Zero
        [void][BgiMcpPreflightNative]::EnumWindows($cb, [IntPtr]::Zero)
        $chosen = $script:chosenHwnd
        if ($chosen -ne [IntPtr]::Zero) {
            $cr = New-Object BgiMcpPreflightNative+RECT
            [void][BgiMcpPreflightNative]::GetClientRect($chosen, [ref]$cr)
            $gameWindow.found = $true
            $gameWindow.hwnd = $chosen.ToInt64()
            $gameWindow.minimized = [BgiMcpPreflightNative]::IsIconic($chosen)
            $gameWindow.width = [int]$cr.Right
            $gameWindow.height = [int]$cr.Bottom
            $gameWindow.isForeground = ($fg -eq $chosen)
        }
    }

    $gg = [ordered]@{ renderer = $null; gpuClass = $null; deviceRemovedLoop = $false; lastWriteTime = $null }
    if (-not [string]::IsNullOrWhiteSpace($LogFile) -and (Test-Path -LiteralPath $LogFile)) {
        try {
            $fs = New-Object System.IO.FileStream($LogFile, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
            try {
                $gg.lastWriteTime = (Get-Item -LiteralPath $LogFile).LastWriteTime.ToString('o')
                $head = Read-Slice $fs 0 65536
                $idx = $head.LastIndexOf('Start Custom Log')
                $block = if ($idx -ge 0) { $head.Substring($idx) } else { $head }
                $rm = [regex]::Match($block, 'Renderer:\s*([^\r\n]+)')
                if ($rm.Success) { $gg.renderer = $rm.Groups[1].Value.Trim() }
                $gm = [regex]::Match($block, 'Version:\s*[^\r\n]*,\s*(Integrated|Discrete)\s+GPU')
                if ($gm.Success) { $gg.gpuClass = $gm.Groups[1].Value }
                $tail = Read-Slice $fs ($fs.Length - 32768) 32768
                $gg.deviceRemovedLoop = ($tail -match '887a0005')
            } finally { $fs.Close() }
        } catch { }
    }

    $curSession = [int][Diagnostics.Process]::GetCurrentProcess().SessionId
    return [ordered]@{
        sessionId = $TargetSession
        currentSessionId = $curSession
        wts = $wts
        memory = $mem
        bgiProcesses = $bgi
        gameProcesses = $games
        blockingDialogs = $dialogs
        gameWindow = $gameWindow
        gameGraphics = $gg
    }
}

try {
    $curSession = [int][Diagnostics.Process]::GetCurrentProcess().SessionId
    if (-not $InSession -and $SessionId -gt 0 -and $SessionId -ne $curSession) {
        $tmpOut = Join-Path $env:TEMP ('bgi-preflight-ps-' + [guid]::NewGuid().ToString('N') + '.json')
        $svc = New-Object -ComObject Schedule.Service
        $svc.Connect()
        $rootFolder = $svc.GetFolder('\')
        $name = 'BGI-MCP-Preflight-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
        $td = $svc.NewTask(0)
        $td.Principal.LogonType = 3
        $td.Principal.RunLevel = 1
        $td.Settings.AllowDemandStart = $true
        $td.Settings.ExecutionTimeLimit = 'PT0S'
        $act = $td.Actions.Create(0)
        $act.Path = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
        $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath, '-InSession', '-SessionId', [string]$SessionId, '-OutFile', $tmpOut, '-LogPath', $LogPath)
        $quoted = @()
        foreach ($a in $argList) { if ($a -match '[\s"]') { $quoted += ('"' + ($a -replace '"', '\"') + '"') } else { $quoted += $a } }
        $act.Arguments = ($quoted -join ' ')
        try {
            $rootFolder.RegisterTaskDefinition($name, $td, 2, $null, $null, 3) | Out-Null
            $reg = $rootFolder.GetTask($name)
            $reg.RunEx($null, 4, $SessionId, $null) | Out-Null
            $deadline = (Get-Date).AddSeconds(20)
            while (-not (Test-Path -LiteralPath $tmpOut) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 200 }
            if (-not (Test-Path -LiteralPath $tmpOut)) { throw 'preflight timed out waiting for in-session worker' }
            Start-Sleep -Milliseconds 100
            Write-Output (Get-Content -LiteralPath $tmpOut -Raw -Encoding UTF8)
        } finally {
            try { $rootFolder.DeleteTask($name, 0) } catch { }
            Remove-Item -LiteralPath $tmpOut -Force -ErrorAction SilentlyContinue
        }
    } else {
        $target = if ($SessionId -gt 0) { $SessionId } else { $curSession }
        $obj = Invoke-Collect $target $LogPath
        $json = $obj | ConvertTo-Json -Depth 8 -Compress
        if (-not [string]::IsNullOrWhiteSpace($OutFile)) {
            $tmpFile = $OutFile + '.tmp'
            [IO.File]::WriteAllText($tmpFile, $json, (New-Object System.Text.UTF8Encoding($false)))
            Move-Item -LiteralPath $tmpFile -Destination $OutFile -Force
        }
        Write-Output $json
    }
} catch {
    $err = [ordered]@{ ok = $false; error = [string]$_.Exception.Message }
    $err | ConvertTo-Json -Compress
    exit 1
}
