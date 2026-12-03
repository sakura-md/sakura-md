# Imports a type settings file into a Sakura Editor profile through Sakura's own UI, the way a
# user does: the startup macro opens the type list (TypeList), then this script presses Import,
# enters the file in the file dialog, confirms "add as a new type" and closes the dialogs. Sakura
# saves the profile's sakura.ini when it exits, so the caller can read the imported type.
#
# Dialog texts are passed in by the caller so that this file stays ASCII (Windows PowerShell 5.1
# reads scripts without a byte order mark in the ANSI code page).
param(
  [Parameter(Mandatory)] [string]$SakuraExe,
  [Parameter(Mandatory)] [string]$ProfileName,
  [Parameter(Mandatory)] [string]$MacroFile,
  [Parameter(Mandatory)] [string]$TypeFile,
  [Parameter(Mandatory)] [string]$TypeListTitle,
  [Parameter(Mandatory)] [string]$ImportButton,
  [Parameter(Mandatory)] [string]$ConfirmTitle,
  [Parameter(Mandatory)] [string]$AddNewButton,
  [Parameter(Mandatory)] [string]$MacroRunningText,
  [int]$TimeoutSeconds = 30
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class SakuraUi {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, EntryPoint="SendMessageW")] public static extern IntPtr SendMessageText(IntPtr h, uint m, IntPtr w, string l);
  public static string Text(IntPtr h) { var s = new StringBuilder(1024); GetWindowText(h, s, 1024); return s.ToString(); }
  public static string Class(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
  public static List<IntPtr> Dialogs(HashSet<uint> pids) {
    var list = new List<IntPtr>();
    EnumWindows((h, l) => { uint pid; GetWindowThreadProcessId(h, out pid);
      if (pids.Contains(pid) && IsWindowVisible(h) && Class(h) == "#32770") list.Add(h); return true; }, IntPtr.Zero);
    return list;
  }
  // Every top-level window of a process, described for diagnostics.
  public static List<string> Windows(uint target) {
    var list = new List<string>();
    EnumWindows((h, l) => { uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid == target) list.Add(string.Format("{0} visible={1} enabled={2} [{3}]", Class(h), IsWindowVisible(h), IsWindowEnabled(h), Text(h)));
      return true; }, IntPtr.Zero);
    return list;
  }
  public static List<IntPtr> Children(IntPtr p) {
    var list = new List<IntPtr>();
    EnumChildWindows(p, (h, l) => { list.Add(h); return true; }, IntPtr.Zero);
    return list;
  }
}
"@
$BM_CLICK = 0x00F5
$BM_GETCHECK = 0x00F0
$WM_SETTEXT = 0x000C
$IDOK = 1
$IDCANCEL = 2
$FILE_NAME_BOX = 1148 # cmb13 / edt1 in the common file dialog

function Get-ProfilePids {
  $set = New-Object 'System.Collections.Generic.HashSet[uint32]'
  Get-CimInstance Win32_Process -Filter "Name='sakura.exe'" |
    Where-Object { $_.CommandLine -like "*-PROF=$ProfileName *" -or $_.CommandLine -like "*-PROF=`"$ProfileName`"*" } |
    ForEach-Object { [void]$set.Add([uint32]$_.ProcessId) }
  return , $set
}
function Wait-Dialog([scriptblock]$Match, [string]$What) {
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    foreach ($h in [SakuraUi]::Dialogs((Get-ProfilePids))) {
      if ([SakuraUi]::IsWindowEnabled($h) -and (& $Match $h)) { return $h }
    }
    Start-Sleep -Milliseconds 200
  }
  [Console]::Error.WriteLine("Sakura processes and their windows when waiting for $What timed out:")
  [Console]::Error.WriteLine("  type list title as received: $(($TypeListTitle.ToCharArray() | ForEach-Object { '{0:X4}' -f [int]$_ }) -join ' ')")
  Get-CimInstance Win32_Process -Filter "Name='sakura.exe'" | ForEach-Object {
    [Console]::Error.WriteLine("  $($_.ProcessId) session $($_.SessionId): $($_.CommandLine)")
    foreach ($w in [SakuraUi]::Windows([uint32]$_.ProcessId)) { [Console]::Error.WriteLine("    $w") }
  }
  throw "timed out waiting for $What"
}
function Get-Child([IntPtr]$Dialog, [scriptblock]$Match) {
  foreach ($c in [SakuraUi]::Children($Dialog)) { if (& $Match $c) { return $c } }
  return [IntPtr]::Zero
}
function Get-Button([IntPtr]$Dialog, [string]$Text) {
  $button = Get-Child $Dialog { param($c) [SakuraUi]::Class($c) -eq 'Button' -and [SakuraUi]::Text($c) -eq $Text }
  if ($button -eq [IntPtr]::Zero) { throw "no button '$Text' in '$([SakuraUi]::Text($Dialog))'" }
  return $button
}
function Get-NameBox([IntPtr]$Dialog) {
  Get-Child $Dialog { param($c) [SakuraUi]::Class($c) -eq 'Edit' -and [SakuraUi]::GetDlgCtrlID($c) -eq $FILE_NAME_BOX }
}
function Test-MacroRunning([IntPtr]$Dialog) {
  (Get-Child $Dialog { param($c) [SakuraUi]::Text($c).StartsWith($MacroRunningText) }) -ne [IntPtr]::Zero
}
# PostMessage, not SendMessage: the buttons open modal dialogs, and a sent message would wait for them.
function Click([IntPtr]$Button) { [void][SakuraUi]::PostMessage($Button, $BM_CLICK, [IntPtr]::Zero, [IntPtr]::Zero) }

# On failure, close this profile's Sakura so that no dialog is left open.
try {
  Start-Process -FilePath $SakuraExe -ArgumentList "-PROF=$ProfileName", "-M=$MacroFile" | Out-Null

  $list = Wait-Dialog { param($h) [SakuraUi]::Text($h) -eq $TypeListTitle } 'the type list'
  Click (Get-Button $list $ImportButton)

  $open = Wait-Dialog { param($h) $h -ne $list -and (Get-NameBox $h) -ne [IntPtr]::Zero } 'the file dialog'
  [void][SakuraUi]::SendMessageText((Get-NameBox $open), $WM_SETTEXT, [IntPtr]::Zero, $TypeFile)
  Click ([SakuraUi]::GetDlgItem($open, $IDOK))

  $confirm = Wait-Dialog { param($h) [SakuraUi]::Text($h) -eq $ConfirmTitle } 'the import confirmation'
  if ([SakuraUi]::SendMessage((Get-Button $confirm $AddNewButton), $BM_GETCHECK, [IntPtr]::Zero, [IntPtr]::Zero) -ne 1) {
    throw "'$AddNewButton' is not selected by default"
  }
  Click ([SakuraUi]::GetDlgItem($confirm, $IDOK))

  # The result message (or an error message) from CImpExpManager::ImportUI.
  $result = Wait-Dialog {
    param($h) $h -ne $list -and $h -ne $confirm -and [SakuraUi]::Text($h) -ne $TypeListTitle -and
      [SakuraUi]::Text($h) -ne $ConfirmTitle -and -not (Test-MacroRunning $h)
  } 'the import result'
  [SakuraUi]::Children($result) | Where-Object { [SakuraUi]::Class($_) -eq 'Static' -and [SakuraUi]::Text($_) } |
    ForEach-Object { [SakuraUi]::Text($_) }
  Click (Get-Child $result { param($c) [SakuraUi]::Class($c) -eq 'Button' })

  $list = Wait-Dialog { param($h) [SakuraUi]::Text($h) -eq $TypeListTitle } 'the type list after the import'
  Click ([SakuraUi]::GetDlgItem($list, $IDCANCEL))

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-ProfilePids).Count -gt 0) {
    if ((Get-Date) -gt $deadline) { throw 'Sakura did not exit after the import' }
    Start-Sleep -Milliseconds 300
  }
} catch {
  foreach ($id in (Get-ProfilePids)) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
  throw
}
