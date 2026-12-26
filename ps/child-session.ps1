param(
    [Parameter(Mandatory = $true)][string]$BgiExe,
    [Parameter(Mandatory = $true)][string]$BgiRoot,
    [int]$TimeoutSeconds = 150
)

# UI automation: ensure a BetterGI Child Session ("BetterGI 桌面分身") exists.
# Mirrors the tested flow: open BetterGI -> Home nav "启动" -> card "BetterGI 桌面分身" -> "打开" -> "启动" (AutomationId=StartButton) -> wait WTS child session.
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
$OutputEncoding = [System.Text.Encoding]::UTF8

function Emit($obj) { $obj | ConvertTo-Json -Depth 6 -Compress }

function Ensure-Native {
    if ('BgiMcpChildNative' -as [type]) { return }
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class BgiMcpChildNative {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("wtsapi32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool WTSIsChildSessionsEnabled(out bool enabled);

    [DllImport("wtsapi32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool WTSGetChildSessionId(out uint sessionId);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int maxCount);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool ShowWindow(IntPtr hWnd, int command);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool SetCursorPos(int x, int y);

    [DllImport("user32.dll")]
    public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extraInfo);

    public static string[] ListWindowsForPid(int targetPid, bool includeHidden) {
        var results = new List<string>();
        EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) {
            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            if (pid != (uint)targetPid) return true;
            if (!includeHidden && !IsWindowVisible(hWnd)) return true;
            int len = GetWindowTextLength(hWnd);
            var sb = new StringBuilder(Math.Max(len + 2, 64));
            GetWindowText(hWnd, sb, sb.Capacity);
            results.Add(((long)hWnd).ToString() + "\t" + sb.ToString());
            return true;
        }, IntPtr.Zero);
        return results.ToArray();
    }
}
'@
}

function Get-ChildSessionIdValue {
    Ensure-Native
    $id = [uint32]0
    $ok = [BgiMcpChildNative]::WTSGetChildSessionId([ref]$id)
    if (-not $ok -or $id -eq [uint32]::MaxValue -or $id -eq 0) { return $null }
    return [int]$id
}

function Invoke-Action {
    param($Element)
    $tryPatterns = @(
        [System.Windows.Automation.InvokePattern]::Pattern,
        [System.Windows.Automation.SelectionItemPattern]::Pattern,
        [System.Windows.Automation.TogglePattern]::Pattern
    )
    foreach ($pat in $tryPatterns) {
        try {
            $obj = $Element.GetCurrentPattern($pat)
            if ($obj) {
                if ($pat -eq [System.Windows.Automation.InvokePattern]::Pattern) { $obj.Invoke(); return $true }
                if ($pat -eq [System.Windows.Automation.SelectionItemPattern]::Pattern) { $obj.Select(); return $true }
                if ($pat -eq [System.Windows.Automation.TogglePattern]::Pattern) { $obj.Toggle(); return $true }
            }
        } catch { }
    }
    try {
        $r = $Element.Current.BoundingRectangle
        if ($r.Width -gt 1 -and $r.Height -gt 1) {
            $x = [int]($r.X + $r.Width / 2)
            $y = [int]($r.Y + $r.Height / 2)
            [void][BgiMcpChildNative]::SetCursorPos($x, $y)
            [BgiMcpChildNative]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
            Start-Sleep -Milliseconds 80
            [BgiMcpChildNative]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
            return $true
        }
    } catch { }
    return $false
}

function Find-CardButton {
    param($RootElement)
    $btnType = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
    $titleCond = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, 'BetterGI 桌面分身')
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
    $buttons = $RootElement.FindAll([System.Windows.Automation.TreeScope]::Descendants, $btnType)
    foreach ($b in $buttons) {
        try {
            if ($b.Current.Name -ne '打开' -or -not $b.Current.IsEnabled) { continue }
            $cur = $b
            for ($depth = 0; $depth -lt 12 -and $cur; $depth++) {
                if ($cur.Current.ClassName -like '*CardControl*') {
                    $found = $cur.FindAll([System.Windows.Automation.TreeScope]::Descendants, $titleCond)
                    if ($found -and $found.Count -gt 0) { return $b }
                }
                if ($cur.Current.ControlType -eq [System.Windows.Automation.ControlType]::Window) { break }
                $cur = $walker.GetParent($cur)
            }
        } catch { }
    }
    return $null
}

function Invoke-HomeNav {
    param($RootElement)
    $nameCond = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, '启动')
    $items = $RootElement.FindAll([System.Windows.Automation.TreeScope]::Descendants, $nameCond)
    foreach ($it in $items) {
        try {
            $ct = $it.Current.ControlType
            $cn = $it.Current.ClassName
            if ($cn -match 'NavigationViewItem|ListBoxItem' -or $ct -eq [System.Windows.Automation.ControlType]::ListItem -or $ct -eq [System.Windows.Automation.ControlType]::MenuItem) {
                if (Invoke-Action $it) { return $true }
            }
        } catch { }
    }
    return $false
}

function Get-RootHwnd {
    param([int]$RootPid)
    Ensure-Native
    $wins = [BgiMcpChildNative]::ListWindowsForPid($RootPid, $false)
    foreach ($entry in $wins) {
        $parts = $entry -split "`t", 2
        if ($parts.Count -eq 2 -and $parts[1] -like '*更好的原神*') { return [IntPtr][Convert]::ToInt64($parts[0]) }
    }
    try {
        $p = Get-Process -Id $RootPid -ErrorAction Stop
        if ($p.MainWindowHandle -ne [IntPtr]::Zero) { return $p.MainWindowHandle }
    } catch { }
    foreach ($entry in $wins) {
        $parts = $entry -split "`t", 2
        if ($parts.Count -eq 2 -and $parts[1].Length -gt 0) { return [IntPtr][Convert]::ToInt64($parts[0]) }
    }
    return [IntPtr]::Zero
}

function Get-TwinHwnd {
    param([int]$RootPid)
    Ensure-Native
    $wins = [BgiMcpChildNative]::ListWindowsForPid($RootPid, $true)
    foreach ($entry in $wins) {
        $parts = $entry -split "`t", 2
        if ($parts.Count -eq 2 -and $parts[1] -like '*桌面分身*') { return [IntPtr][Convert]::ToInt64($parts[0]) }
    }
    return [IntPtr]::Zero
}

try {
    [void][Reflection.Assembly]::LoadWithPartialName('UIAutomationClient')
    [void][Reflection.Assembly]::LoadWithPartialName('UIAutomationTypes')
    Ensure-Native

    $existing = Get-ChildSessionIdValue
    if ($null -ne $existing) {
        Emit ([ordered]@{ ok = $true; existed = $true; childSessionId = $existing })
        exit 0
    }

    $sessionId = [Diagnostics.Process]::GetCurrentProcess().SessionId
    $rootProc = $null
    $rootHwnd = [IntPtr]::Zero
    $deadline = [DateTime]::UtcNow.AddSeconds(60)
    while ([DateTime]::UtcNow -lt $deadline) {
        $procs = @(Get-CimInstance Win32_Process -Filter "Name='BetterGI.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $sessionId })
        foreach ($p in $procs) {
            $h = Get-RootHwnd $p.ProcessId
            if ($h -ne [IntPtr]::Zero) { $rootProc = $p; $rootHwnd = $h; break }
        }
        if ($rootHwnd -ne [IntPtr]::Zero) { break }
        if (-not $procs -or $procs.Count -eq 0) {
            try { Start-Process -FilePath $BgiExe -WorkingDirectory $BgiRoot | Out-Null } catch { throw ('start root BetterGI failed: ' + $_.Exception.Message) }
        }
        Start-Sleep -Seconds 3
    }
    if ($rootHwnd -eq [IntPtr]::Zero) { throw "no BetterGI root window in session $sessionId within 60s (desktop locked?)" }

    [void][BgiMcpChildNative]::ShowWindow($rootHwnd, 9)
    try { [void][BgiMcpChildNative]::SetForegroundWindow($rootHwnd) } catch { }
    Start-Sleep -Seconds 2

    $rootEl = [System.Windows.Automation.AutomationElement]::FromHandle($rootHwnd)
    $cardBtn = $null
    for ($attempt = 0; $attempt -lt 4 -and -not $cardBtn; $attempt++) {
        [void](Invoke-HomeNav $rootEl)
        Start-Sleep -Seconds 2
        $cardBtn = Find-CardButton $rootEl
    }
    if (-not $cardBtn) { throw 'card button [BetterGI 桌面分身 -> 打开] not found on Home page' }
    if (-not (Invoke-Action $cardBtn)) { throw 'failed to invoke the card open button' }

    $twinDeadline = [DateTime]::UtcNow.AddSeconds(30)
    $twinHwnd = [IntPtr]::Zero
    while ([DateTime]::UtcNow -lt $twinDeadline -and $twinHwnd -eq [IntPtr]::Zero) {
        Start-Sleep -Seconds 2
        $twinHwnd = Get-TwinHwnd $rootProc.ProcessId
    }
    if ($twinHwnd -eq [IntPtr]::Zero) { throw 'desktop twin window did not appear within 30s' }

    $twinEl = [System.Windows.Automation.AutomationElement]::FromHandle($twinHwnd)
    $autoIdCond = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::AutomationIdProperty, 'StartButton')
    $startBtn = $twinEl.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $autoIdCond)
    if (-not $startBtn) {
        $btnType = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
        $buttons = $twinEl.FindAll([System.Windows.Automation.TreeScope]::Descendants, $btnType)
        foreach ($b in $buttons) { if ($b.Current.Name -eq '启动') { $startBtn = $b; break } }
    }
    if (-not $startBtn) { throw 'StartButton not found in desktop twin window' }
    if (-not (Invoke-Action $startBtn)) { throw 'failed to invoke StartButton' }

    $startDeadline = [DateTime]::UtcNow.AddSeconds([Math]::Max(15, $TimeoutSeconds))
    while ([DateTime]::UtcNow -lt $startDeadline) {
        $cid = Get-ChildSessionIdValue
        if ($null -ne $cid) {
            Emit ([ordered]@{ ok = $true; existed = $false; childSessionId = $cid })
            exit 0
        }
        Start-Sleep -Seconds 2
    }
    throw "Child Session was not created within $TimeoutSeconds seconds (possible Windows credential prompt waiting for the account password)"
} catch {
    Emit ([ordered]@{ ok = $false; error = [string]$_.Exception.Message })
    exit 1
}
