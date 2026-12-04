# Experiment: types into Sakura Editor from outside, as a keyboard does, and reports the editor
# process's memory and handles. Unlike typing from a macro (Editor.Char), no script is running
# in Sakura while a plug runs.
#
# Starts Sakura with the given profile and document, sends WM_CHAR 'a' to the editor view
# $Count times (SendMessage, so each character is handled before the next), and then ends the
# profile's Sakura processes without saving.
param(
  [Parameter(Mandatory = $true)] [string]$SakuraExe,
  [Parameter(Mandatory = $true)] [string]$ProfileName,
  [Parameter(Mandatory = $true)] [string]$Document,
  [int]$Count = 1000,
  [int]$Step = 250,
  # If given: before measuring, type 'b' once and require the plug to create this file.
  [string]$ProbeFile
)
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class SakuraWindow
{
    delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc proc, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr hwnd, out int processId);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, int flags, int timeout, out IntPtr result);

    static string ClassOf(IntPtr hwnd)
    {
        StringBuilder name = new StringBuilder(256);
        GetClassName(hwnd, name, name.Capacity);
        return name.ToString();
    }

    /// <summary>The visible editor view (class SakuraView + version) of a process, or zero.</summary>
    public static IntPtr FindView(int processId)
    {
        IntPtr view = IntPtr.Zero;
        EnumWindows(delegate (IntPtr top, IntPtr unused) {
            int owner;
            GetWindowThreadProcessId(top, out owner);
            if (owner != processId || !ClassOf(top).StartsWith("TextEditorWindow")) return true;
            EnumChildWindows(top, delegate (IntPtr child, IntPtr unused2) {
                if (ClassOf(child).StartsWith("SakuraView") && IsWindowVisible(child)) { view = child; return false; }
                return true;
            }, IntPtr.Zero);
            return view == IntPtr.Zero;
        }, IntPtr.Zero);
        return view;
    }

    /// <summary>Sends WM_CHAR and waits until the view has handled it.</summary>
    public static void Type(IntPtr view, char character)
    {
        const int WM_CHAR = 0x0102, SMTO_ABORTIFHUNG = 0x0002;
        IntPtr result;
        if (SendMessageTimeout(view, WM_CHAR, (IntPtr)character, (IntPtr)1, SMTO_ABORTIFHUNG, 30000, out result) == IntPtr.Zero)
            throw new TimeoutException("Sakura Editor did not handle WM_CHAR within 30 s (is a dialog open?)");
    }
}
'@

function Get-ProfileProcesses {
  $p = $ProfileName
  @(Get-CimInstance Win32_Process -Filter "Name='sakura.exe'" | Where-Object {
      $_.CommandLine -like "*-PROF=$p *" -or $_.CommandLine -like "*-PROF=`"$p`"*" })
}

function Get-Usage([int]$ProcessId) {
  $process = Get-Process -Id $ProcessId
  '{0} MB, {1} handles' -f [math]::Round($process.PrivateMemorySize64 / 1MB), $process.HandleCount
}

if ((Get-ProfileProcesses).Count -gt 0) { throw "Sakura Editor of the profile $ProfileName is already running" }
Start-Process -FilePath $SakuraExe -ArgumentList "-PROF=$ProfileName", "`"$Document`"" | Out-Null
try {
  $deadline = (Get-Date).AddSeconds(30)
  $editor = $null
  $view = [IntPtr]::Zero
  while ($view -eq [IntPtr]::Zero) {
    if ((Get-Date) -gt $deadline) { throw 'The Sakura Editor window did not appear within 30 s' }
    Start-Sleep -Milliseconds 300
    $editor = Get-ProfileProcesses | Where-Object { $_.CommandLine -notlike '*-NOWIN*' } | Select-Object -First 1
    if ($editor) { $view = [SakuraWindow]::FindView([int]$editor.ProcessId) }
  }
  $editorId = [int]$editor.ProcessId
  Start-Sleep -Seconds 1
  if ($ProbeFile) {
    [SakuraWindow]::Type($view, [char]'b')
    if (-not (Test-Path -LiteralPath $ProbeFile)) { throw "The SmartIndent plug did not run: no $ProbeFile" }
    "- probe: the SmartIndent plug ran"
  }
  "- start: $(Get-Usage $editorId)"
  $watch = [Diagnostics.Stopwatch]::new()
  for ($done = 0; $done -lt $Count; $done += $Step) {
    $watch.Restart()
    for ($i = 0; $i -lt $Step; $i++) { [SakuraWindow]::Type($view, [char]'a') }
    $each = $watch.Elapsed.TotalMilliseconds / $Step
    "- after $($done + $Step) keystrokes: {0:0.0} ms each, $(Get-Usage $editorId)" -f $each
  }
} finally {
  foreach ($process in Get-ProfileProcesses) { Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue }
}
