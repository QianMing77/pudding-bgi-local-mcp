using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

internal static class Native
{
    [DllImport("wtsapi32.dll", SetLastError = true)]
    public static extern bool WTSIsChildSessionsEnabled(out bool pbEnabled);

    [DllImport("wtsapi32.dll", SetLastError = true)]
    public static extern bool WTSGetChildSessionId(out uint pSessionId);

    [StructLayout(LayoutKind.Sequential)]
    public struct MEMORYSTATUSEX
    {
        public uint dwLength;
        public uint dwMemoryLoad;
        public ulong ullTotalPhys, ullAvailPhys, ullTotalPageFile, ullAvailPageFile;
        public ulong ullTotalVirtual, ullAvailVirtual, ullAvailExtendedVirtual;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool CloseHandle(IntPtr hObject);

    [DllImport("ntdll.dll")]
    public static extern int NtQueryInformationProcess(IntPtr processHandle, int processInformationClass, IntPtr processInformation, int processInformationLength, out int returnLength);

    [DllImport("kernel32.dll")]
    public static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lp);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT r);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}

internal static class Program
{
    private static readonly string[] BgiNames = { "BetterGI.exe" };
    private static readonly string[] GameNames = { "YuanShen.exe", "GenshinImpact.exe" };
    private static readonly string[] DialogNames = { "OpenWith.exe", "CredentialUIBroker.exe" };

    private static string Str(object? v) => v == null ? "" : Convert.ToString(v) ?? "";

    private static string CommandLineOf(int pid)
    {
        const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
        const int ProcessCommandLineInformation = 60;
        IntPtr h = Native.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (h == IntPtr.Zero) return "";
        try
        {
            int size = 0;
            Native.NtQueryInformationProcess(h, ProcessCommandLineInformation, IntPtr.Zero, 0, out size);
            if (size <= 0) return "";
            IntPtr buf = Marshal.AllocHGlobal(size);
            try
            {
                int status = Native.NtQueryInformationProcess(h, ProcessCommandLineInformation, buf, size, out size);
                if (status != 0) return "";
                ushort byteLen = (ushort)Marshal.ReadInt16(buf, 0);
                IntPtr textPtr = Marshal.ReadIntPtr(buf, IntPtr.Size == 8 ? 8 : 4);
                return byteLen > 0 && textPtr != IntPtr.Zero ? (Marshal.PtrToStringUni(textPtr, byteLen / 2) ?? "") : "";
            }
            finally { Marshal.FreeHGlobal(buf); }
        }
        finally { Native.CloseHandle(h); }
    }

    private static List<Dictionary<string, object?>> QueryProcesses()
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            { "BetterGI", "YuanShen", "GenshinImpact", "OpenWith", "CredentialUIBroker" };
        var rows = new List<Dictionary<string, object?>>();
        foreach (var p in Process.GetProcesses())
        {
            try
            {
                if (!names.Contains(p.ProcessName)) continue;
                string exe = "";
                try { exe = p.MainModule?.FileName ?? ""; } catch { }
                rows.Add(new Dictionary<string, object?>
                {
                    ["name"] = p.ProcessName + ".exe",
                    ["pid"] = p.Id,
                    ["sessionId"] = p.SessionId,
                    ["exe"] = exe,
                    ["cmd"] = CommandLineOf(p.Id),
                });
            }
            catch { }
            finally { p.Dispose(); }
        }
        return rows;
    }

    private static object WtsState()
    {
        bool enabled = false;
        bool okEn = Native.WTSIsChildSessionsEnabled(out enabled);
        uint sid = 0;
        bool okSid = Native.WTSGetChildSessionId(out sid);
        int? childId = (okSid && sid != 0 && sid != uint.MaxValue) ? (int)sid : null;
        return new { enabled = okEn && enabled, childSessionId = childId };
    }

    private static object MemoryInfo()
    {
        var m = new Native.MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf<Native.MEMORYSTATUSEX>() };
        Native.GlobalMemoryStatusEx(ref m);
        // ullAvailPageFile in GlobalMemoryStatusEx reports available commit, not pagefile free space.
        return new
        {
            freeCommitGB = Math.Round(m.ullAvailPageFile / 1073741824.0, 2),
            commitLimitGB = Math.Round(m.ullTotalPageFile / 1073741824.0, 2),
            freePhysMB = (long)(m.ullAvailPhys / 1048576UL),
        };
    }

    private static string ReadSlice(FileStream fs, long offset, int max)
    {
        fs.Seek(Math.Max(0, offset), SeekOrigin.Begin);
        byte[] buf = new byte[max];
        int read = fs.Read(buf, 0, max);
        return Encoding.UTF8.GetString(buf, 0, read);
    }

    private static object GameGraphics(string logPath)
    {
        if (!File.Exists(logPath)) return new { renderer = (string?)null, gpuClass = (string?)null, deviceRemovedLoop = false, lastWriteTime = (string?)null };
        string renderer = "", gpuClass = "", tail = "";
        DateTime? mtime = null;
        try
        {
            using var fs = new FileStream(logPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            mtime = File.GetLastWriteTime(logPath);
            string head = ReadSlice(fs, 0, 65536);
            int start = head.LastIndexOf("Start Custom Log", StringComparison.Ordinal);
            string block = start >= 0 ? head.Substring(start) : head;
            var rm = Regex.Match(block, @"Renderer:\s*([^\r\n]+)");
            if (rm.Success) renderer = rm.Groups[1].Value.Trim();
            var gm = Regex.Match(block, @"Version:\s*[^\r\n]*,\s*(Integrated|Discrete)\s+GPU");
            if (gm.Success) gpuClass = gm.Groups[1].Value;
            tail = ReadSlice(fs, fs.Length - 32768, 32768);
        }
        catch { }
        return new
        {
            renderer = renderer.Length > 0 ? renderer : null,
            gpuClass = gpuClass.Length > 0 ? gpuClass : null,
            deviceRemovedLoop = tail.Contains("887a0005", StringComparison.OrdinalIgnoreCase),
            lastWriteTime = mtime?.ToString("o"),
        };
    }

    private static object GameWindowState(int targetSessionId)
    {
        var pids = new HashSet<uint>();
        foreach (var p in Process.GetProcessesByName("YuanShen"))
        {
            if (p.SessionId == targetSessionId) pids.Add((uint)p.Id);
            p.Dispose();
        }
        foreach (var p in Process.GetProcessesByName("GenshinImpact"))
        {
            if (p.SessionId == targetSessionId) pids.Add((uint)p.Id);
            p.Dispose();
        }
        if (pids.Count == 0) return new { found = false, hwnd = 0L, minimized = false, width = 0, height = 0, isForeground = false, foregroundProcess = (string?)null };

        IntPtr fg = Native.GetForegroundWindow();
        Native.GetWindowThreadProcessId(fg, out uint fgPid);
        string? fgName = null;
        try { fgName = Process.GetProcessById((int)fgPid).ProcessName; } catch { }

        IntPtr chosen = IntPtr.Zero;
        int chosenArea = 0;
        Native.EnumWindows((h, l) =>
        {
            Native.GetWindowThreadProcessId(h, out uint p);
            if (!pids.Contains(p)) return true;
            var cls = new StringBuilder(128);
            Native.GetClassName(h, cls, cls.Capacity);
            if (cls.ToString() != "UnityWndClass") return true;
            Native.GetClientRect(h, out var r);
            int area = r.Right * r.Bottom;
            if (chosen == IntPtr.Zero || area > chosenArea) { chosen = h; chosenArea = area; }
            return true;
        }, IntPtr.Zero);

        if (chosen == IntPtr.Zero) return new { found = false, hwnd = 0L, minimized = false, width = 0, height = 0, isForeground = false, foregroundProcess = fgName };
        Native.GetClientRect(chosen, out var cr);
        return new
        {
            found = true,
            hwnd = chosen.ToInt64(),
            minimized = Native.IsIconic(chosen),
            width = cr.Right,
            height = cr.Bottom,
            isForeground = fg == chosen,
            foregroundProcess = fgName,
        };
    }

    private static Dictionary<string, object?> CollectStatus()
    {
        var all = QueryProcesses();
        var bgi = all.Where(r => BgiNames.Contains((string)r["name"]!)).ToList();
        var games = all.Where(r => GameNames.Contains((string)r["name"]!)).ToList();
        bool isAdmin = false;
        try
        {
            using var id = System.Security.Principal.WindowsIdentity.GetCurrent();
            isAdmin = new System.Security.Principal.WindowsPrincipal(id).IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator);
        }
        catch { }
        return new Dictionary<string, object?>
        {
            ["currentSessionId"] = Process.GetCurrentProcess().SessionId,
            ["isAdmin"] = isAdmin,
            ["wts"] = WtsState(),
            ["bgiProcesses"] = bgi,
            ["gameProcesses"] = games,
        };
    }

    private static Dictionary<string, object?> CollectPreflight(int sessionId, string logPath)
    {
        var st = CollectStatus();
        var all = QueryProcesses();
        var dialogs = all
            .Where(r => DialogNames.Contains((string)r["name"]!) && (int)r["sessionId"]! == sessionId)
            .Select(r => new { name = r["name"], pid = r["pid"], sessionId = r["sessionId"] })
            .ToList();
        return new Dictionary<string, object?>
        {
            ["sessionId"] = sessionId,
            ["currentSessionId"] = st["currentSessionId"],
            ["wts"] = st["wts"],
            ["memory"] = MemoryInfo(),
            ["bgiProcesses"] = st["bgiProcesses"],
            ["gameProcesses"] = st["gameProcesses"],
            ["blockingDialogs"] = dialogs,
            ["gameWindow"] = GameWindowState(sessionId),
            ["gameGraphics"] = GameGraphics(logPath),
        };
    }

    public static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        string mode = args.Length > 0 ? args[0].ToLowerInvariant() : "status";
        var opts = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        for (int i = 1; i + 1 < args.Length; i += 2) opts[args[i]] = args[i + 1];

        object result;
        if (mode == "status")
        {
            result = CollectStatus();
        }
        else if (mode == "preflight")
        {
            int sid = opts.TryGetValue("--session", out var s) && int.TryParse(s, out int v)
                ? v : Process.GetCurrentProcess().SessionId;
            string logPath = opts.TryGetValue("--log", out var lp) ? lp : "";
            result = CollectPreflight(sid, logPath);
        }
        else
        {
            return 2;
        }

        string json = JsonSerializer.Serialize(result, new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
        if (opts.TryGetValue("--out", out var outFile) && !string.IsNullOrWhiteSpace(outFile))
        {
            string tmpFile = outFile + ".tmp";
            File.WriteAllText(tmpFile, json, new UTF8Encoding(false));
            File.Move(tmpFile, outFile, true);
        }
        Console.WriteLine(json);
        return 0;
    }
}
