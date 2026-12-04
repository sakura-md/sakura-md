# Experiment: do JScript engines that are created, run and closed one after another leave memory
# and handles behind in the process? No Sakura Editor involved. Two hosts:
#
#   ScriptControl  Microsoft's MSScriptControl.ScriptControl
#   IActiveScript  the Active Scripting interfaces called directly, in the order Sakura Editor's
#                  CWSHClient calls them: CLSIDFromProgID("JScript"), SetScriptSite, InitNew,
#                  SetScriptState(STARTED), ParseScriptText, Close, Release
#
# Run it in 32-bit Windows PowerShell, as Sakura Editor is a 32-bit program:
#
#   C:\Windows\SysWOW64\WindowsPowerShell\v1.0\powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\measure-wsh-engine.ps1
param([int]$Count = 1000, [int]$Step = 250)
$ErrorActionPreference = 'Stop'
if ([IntPtr]::Size -ne 4) { throw 'Run this script in 32-bit Windows PowerShell (SysWOW64).' }

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

namespace WshEngine
{
    [ComImport, Guid("BB1A2AE1-A4F9-11cf-8F20-00805F2CD064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IActiveScript
    {
        void SetScriptSite(IActiveScriptSite site);
        void GetScriptSite(ref Guid riid, out IntPtr site);
        void SetScriptState(int state);
        void GetScriptState(out int state);
        void Close();
        void AddNamedItem([MarshalAs(UnmanagedType.LPWStr)] string name, int flags);
        void AddTypeLib(ref Guid typeLib, int major, int minor, int flags);
        void GetScriptDispatch([MarshalAs(UnmanagedType.LPWStr)] string itemName, out IntPtr dispatch);
        void GetCurrentScriptThreadID(out int id);
        void GetScriptThreadID(int win32ThreadId, out int id);
        void GetScriptThreadState(int id, out int state);
        void InterruptScriptThread(int id, IntPtr excepInfo, int flags);
        void Clone(out IntPtr script);
    }

    [ComImport, Guid("BB1A2AE2-A4F9-11cf-8F20-00805F2CD064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IActiveScriptParse32
    {
        void InitNew();
        void AddScriptlet(IntPtr defaultName, IntPtr code, IntPtr itemName, IntPtr subItemName, IntPtr eventName,
            IntPtr delimiter, int sourceContextCookie, int startingLine, int flags, IntPtr name, IntPtr excepInfo);
        [PreserveSig]
        int ParseScriptText([MarshalAs(UnmanagedType.LPWStr)] string code, [MarshalAs(UnmanagedType.LPWStr)] string itemName,
            IntPtr context, [MarshalAs(UnmanagedType.LPWStr)] string delimiter, int sourceContextCookie, int startingLine,
            int flags, IntPtr result, IntPtr excepInfo);
    }

    [ComImport, Guid("DB01A1E3-A42B-11cf-8F20-00805F2CD064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IActiveScriptSite
    {
        [PreserveSig] int GetLCID(out int lcid);
        [PreserveSig] int GetItemInfo([MarshalAs(UnmanagedType.LPWStr)] string name, int returnMask, IntPtr item, IntPtr typeInfo);
        [PreserveSig] int GetDocVersionString(out IntPtr version);
        [PreserveSig] int OnScriptTerminate(IntPtr result, IntPtr excepInfo);
        [PreserveSig] int OnStateChange(int state);
        [PreserveSig] int OnScriptError(IntPtr error);
        [PreserveSig] int OnEnterScript();
        [PreserveSig] int OnLeaveScript();
    }

    public class Site : IActiveScriptSite
    {
        const int E_NOTIMPL = unchecked((int)0x80004001);
        const int TYPE_E_ELEMENTNOTFOUND = unchecked((int)0x8002802B);
        public int Errors;

        public int GetLCID(out int lcid) { lcid = 0; return E_NOTIMPL; }
        public int GetItemInfo(string name, int returnMask, IntPtr item, IntPtr typeInfo) { return TYPE_E_ELEMENTNOTFOUND; }
        public int GetDocVersionString(out IntPtr version) { version = IntPtr.Zero; return E_NOTIMPL; }
        public int OnScriptTerminate(IntPtr result, IntPtr excepInfo) { return 0; }
        public int OnStateChange(int state) { return 0; }
        public int OnScriptError(IntPtr error) { Errors++; return 0; }
        public int OnEnterScript() { return 0; }
        public int OnLeaveScript() { return 0; }
    }

    public static class Host
    {
        const int SCRIPTSTATE_STARTED = 1;
        const int SCRIPTTEXT_ISVISIBLE = 2;

        public static void Run(Type engineType, string code)
        {
            object engine = Activator.CreateInstance(engineType);
            try
            {
                Site site = new Site();
                ((IActiveScript)engine).SetScriptSite(site);
                ((IActiveScriptParse32)engine).InitNew();
                ((IActiveScript)engine).SetScriptState(SCRIPTSTATE_STARTED);
                int hr = ((IActiveScriptParse32)engine).ParseScriptText(code, null, IntPtr.Zero, null, 0, 0, SCRIPTTEXT_ISVISIBLE, IntPtr.Zero, IntPtr.Zero);
                if (hr != 0 || site.Errors != 0) throw new COMException("ParseScriptText failed", hr);
                ((IActiveScript)engine).Close();
            }
            finally
            {
                Marshal.FinalReleaseComObject(engine);
            }
        }
    }

    /// <summary>
    /// Given to a script as a named object: the script calls RunEngine, and the host runs another
    /// engine while the script is running, as Sakura Editor runs a plug when a macro types with
    /// Editor.Char.
    /// </summary>
    [ComVisible(true), ClassInterface(ClassInterfaceType.AutoDispatch)]
    public class Callback
    {
        readonly Type engineType;
        readonly string code;
        public Callback(Type engineType, string code) { this.engineType = engineType; this.code = code; }
        public void RunEngine() { Host.Run(engineType, code); }
    }
}
'@

function Get-Usage {
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
  [GC]::Collect()
  $process = [Diagnostics.Process]::GetCurrentProcess()
  '{0} MB, {1} handles' -f [math]::Round($process.PrivateMemorySize64 / 1MB), $process.HandleCount
}

function Measure-Engines([string]$Title, [scriptblock]$RunOnce) {
  "### $Title"
  & $RunOnce
  "- start: $(Get-Usage)"
  $watch = [Diagnostics.Stopwatch]::StartNew()
  for ($n = 1; $n -le $Count; $n++) {
    & $RunOnce
    if ($n % $Step -eq 0) {
      $each = $watch.Elapsed.TotalMilliseconds / $Step
      "- after $n engines: {0:0.0} ms each, $(Get-Usage)" -f $each
      $watch.Restart()
    }
  }
}

$small = 'var x = 1;'
# Allocates about 10,000 strings, to see whether what is left behind grows with what the script used.
$allocating = 'var a = []; for (var i = 0; i < 10000; i++) a.push("item " + i);'

$control = New-Object -ComObject MSScriptControl.ScriptControl
$control.Language = 'JScript'
$engineName = $control.Eval('ScriptEngine() + " " + ScriptEngineMajorVersion() + "." + ScriptEngineMinorVersion() + "." + ScriptEngineBuildVersion()')
[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($control)

$os = Get-CimInstance Win32_OperatingSystem
"## JScript engines in a 32-bit process on $($os.Caption) ($($os.Version))"
"- engine: $engineName"
foreach ($dll in 'jscript.dll', 'jscript9legacy.dll') {
  $file = Join-Path $env:SystemRoot "SysWOW64\$dll"
  if (Test-Path $file) { "- ${dll}: $((Get-Item $file).VersionInfo.FileVersion)" } else { "- ${dll}: not present" }
}

Measure-Engines "ScriptControl, $Count engines running '$small'" {
  $sc = New-Object -ComObject MSScriptControl.ScriptControl
  $sc.Language = 'JScript'
  $sc.AddCode($small)
  [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($sc)
}

$jscript = [Type]::GetTypeFromProgID('JScript', $true)
Measure-Engines "IActiveScript, $Count engines running '$small'" { [WshEngine.Host]::Run($jscript, $small) }
Measure-Engines "IActiveScript, $Count engines running '$allocating'" { [WshEngine.Host]::Run($jscript, $allocating) }

# The same engines, created while another JScript engine is running a script: an outer
# ScriptControl runs one loop that starts every engine and reads the process's usage itself.
# No CollectGarbage, as in a Sakura Editor macro.
function Measure-Nested([string]$Title, [string]$StartEngine, [object]$Callback) {
  "### $Title"
  $outer = New-Object -ComObject MSScriptControl.ScriptControl
  $outer.Language = 'JScript'
  $outer.AllowUI = $false
  $outer.Timeout = -1
  if ($Callback) { $outer.AddObject('Callback', $Callback) }
  $outer.AddCode(@"
function usage() {
  var e = new Enumerator(GetObject('winmgmts:').ExecQuery('select PrivatePageCount, HandleCount from Win32_Process where ProcessId=$PID'));
  var p = e.item();
  return Math.round(p.PrivatePageCount / 1048576) + ' MB, ' + p.HandleCount + ' handles';
}
function run() {
  var out = ['- start: ' + usage()];
  for (var n = 1; n <= $Count; n++) {
    $StartEngine
    if (n % $Step === 0) out.push('- after ' + n + ' engines: ' + usage());
  }
  return out.join('\n');
}
"@)
  $outer.Eval('run()')
  "- after the outer script returned: $(Get-Usage)"
  [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($outer)
  "- after the outer engine was released: $(Get-Usage)"
}

Measure-Nested "ScriptControl inside a running JScript, $Count engines running '$small'" `
  "var c = new ActiveXObject('MSScriptControl.ScriptControl'); c.Language = 'JScript'; c.AddCode('$small'); c = null;" $null
Measure-Nested "IActiveScript inside a running JScript, $Count engines running '$small' (the outer script calls the host, which runs the engine)" `
  'Callback.RunEngine();' (New-Object WshEngine.Callback -ArgumentList $jscript, $small)
