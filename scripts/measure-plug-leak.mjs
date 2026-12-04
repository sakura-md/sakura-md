// Experiment: do WSH plugs leave memory and handles behind in Sakura Editor, and does typing slow
// down with them? Measures:
//
// 1. JScript engines without Sakura (scripts/measure-wsh-engine.ps1, 32-bit PowerShell): engines
//    created one after another, and engines created while another JScript is running a script.
// 2. Sakura typed into from outside with WM_CHAR, as a keyboard does (scripts/measure-typing.ps1):
//      none        no SmartIndent plug (baseline)
//      empty-plug  a SmartIndent plug whose script does nothing
//      plugin      the built plugin (dist/sakura-md)
// 3. Sakura typed into from a macro (Editor.Char), where every plug runs while the macro runs:
//      empty-plug
//
//   npm run build && node scripts/measure-plug-leak.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SAKURA_EXE, createSakuraProfile, es3Literal, runSakuraMacro, waitForProfileExit } from './lib/hosts.mjs';
import { PLUGIN_FOLDER, PLUGIN_ID } from './lib/plugin-files.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'sakura-md-leak-')));
const resultFile = path.join(work, 'result.txt');
const report = [];

function log(line) {
  console.log(line);
  report.push(line);
}

/** Sets values in sakura.ini; every key must be there already. */
function setIni(file, section, values) {
  const text = fs.readFileSync(file, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const missing = new Set(Object.keys(values));
  let current = '';
  const lines = text.split(eol).map((line) => {
    const header = /^\ufeff?\[(.+)\]$/.exec(line);
    if (header) current = header[1];
    const key = line.slice(0, line.indexOf('='));
    if (header || current !== section || !Object.hasOwn(values, key)) return line;
    missing.delete(key);
    return `${key}=${values[key]}`;
  });
  if (missing.size > 0) throw new Error(`[${section}] ${[...missing].join(', ')} not in ${file}`);
  fs.writeFileSync(file, lines.join(eol));
}

/** The type Sakura uses for .md files: the type that lists the extension, else the first. */
function markdownType(iniFile) {
  const text = fs.readFileSync(iniFile, 'utf8');
  for (const match of text.matchAll(/^\[Types\((\d+)\)\][^[]*?^szTypeExts=(.*)$/gm)) {
    if (match[2].split(/[\s,;]+/).includes('md')) return Number(match[1]);
  }
  return 0;
}

/** Creates a profile for a variant and returns it with a copy of the fixture to type into. */
async function prepareSakura(variant, mode) {
  const profile = `sakura-md-leak-${variant}-${mode}`;
  const profileDir = await createSakuraProfile(profile, work);
  const iniFile = path.join(profileDir, 'sakura.ini');
  if (variant !== 'none') {
    setIni(iniFile, 'Plugin', { EnablePlugin: 1, 'P[00].Name': PLUGIN_FOLDER, 'P[00].Id': PLUGIN_ID });
    // The SmartIndent plug of the plugin in row 0 (CPlug::GetPluginFunctionCode).
    setIni(iniFile, `Types(${markdownType(iniFile)})`, { nSmartIndent: 20000 });
    const pluginDir = path.join(profileDir, 'plugins', PLUGIN_FOLDER);
    fs.cpSync(path.join(ROOT, 'dist/sakura-md'), pluginDir, { recursive: true });
    // Does nothing for the measured keystrokes ('a'). A probe keystroke ('b') before them creates
    // the probe file, which shows that Sakura runs the plug at all.
    if (variant === 'empty-plug') {
      fs.writeFileSync(
        path.join(pluginDir, 'smart-indent.js'),
        `if (Indent.GetChar() == 'b') new ActiveXObject('Scripting.FileSystemObject').CreateTextFile(${es3Literal(probeFile(profile))}, true).Close();\r\n`,
      );
    }
  }
  const doc = path.join(work, `${variant}-${mode}.md`);
  fs.copyFileSync(path.join(ROOT, 'test/fixtures/lists.md'), doc);
  return { profile, profileDir, doc };
}

function probeFile(profile) {
  return path.join(work, `${profile}.probe`);
}

function runPowerShell(exe, script, args) {
  const run = spawnSync(
    exe,
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
    {
      encoding: 'utf8',
      timeout: 20 * 60 * 1000,
    },
  );
  const output = `${run.stdout}${run.stderr}`.trim();
  if (run.status !== 0) throw new Error(`${path.basename(script)} failed (${run.status}): ${output}`);
  return output.split(/\r?\n/);
}

function measureEngines() {
  const powershell32 = path.join(
    process.env.SystemRoot ?? 'C:\\Windows',
    'SysWOW64',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  for (const line of runPowerShell(powershell32, path.join(ROOT, 'scripts/measure-wsh-engine.ps1'), [])) log(line);
}

async function measureTyping(variant) {
  const { profile, profileDir, doc } = await prepareSakura(variant, 'typed');
  const args = ['-SakuraExe', SAKURA_EXE, '-ProfileName', profile, '-Document', doc];
  if (variant === 'empty-plug') args.push('-ProbeFile', probeFile(profile));
  const lines = runPowerShell('powershell.exe', path.join(ROOT, 'scripts/measure-typing.ps1'), args);
  await waitForProfileExit(profile);
  fs.rmSync(profileDir, { recursive: true, force: true });
  log(`### Sakura Editor typed into from outside (WM_CHAR), ${variant}`);
  for (const line of lines) log(line);
}

const MACRO = (profile) => `
function mem() {
  var e = new Enumerator(GetObject('winmgmts:').ExecQuery("select CommandLine, PrivatePageCount, HandleCount from Win32_Process where Name='sakura.exe'"));
  for (; !e.atEnd(); e.moveNext()) {
    var p = e.item();
    var command = String(p.CommandLine);
    if (command.indexOf(${es3Literal(profile)}) >= 0 && command.indexOf('-NOWIN') < 0) {
      return Math.round(p.PrivatePageCount / 1048576) + ' MB, ' + p.HandleCount + ' handles';
    }
  }
  return 'process not found';
}
var out = ['start: ' + mem()];
for (var k = 1; k <= 4; k++) {
  var start = new Date().getTime();
  for (var i = 0; i < 250; i++) Editor.Char(97);
  var each = Math.round((new Date().getTime() - start) / 25) / 10;
  out.push('after ' + (k * 250) + ' keystrokes: ' + each + ' ms each, ' + mem());
}
// Saving the throwaway copy avoids the save prompt on WinClose.
if (Editor.ExpandParameter('\${U?1$:0$}') === '1') Editor.FileSave();
var fso = new ActiveXObject('Scripting.FileSystemObject');
var file = fso.CreateTextFile(${es3Literal(resultFile)}, true, true);
for (var j = 0; j < out.length; j++) file.WriteLine(out[j]);
file.WriteLine('END');
file.Close();
Editor.WinClose();
`;

async function measureMacro(variant) {
  const { profile, profileDir, doc } = await prepareSakura(variant, 'macro');
  const macroFile = path.join(work, `${variant}.macro.js`);
  fs.writeFileSync(macroFile, MACRO(profile));
  const lines = await runSakuraMacro(macroFile, resultFile, { documentFile: doc, profile, timeoutMs: 600000 });
  await waitForProfileExit(profile);
  fs.rmSync(profileDir, { recursive: true, force: true });
  log(`### Sakura Editor typed into from a macro (Editor.Char), ${variant}`);
  for (const line of lines) log(`- ${line}`);
}

// --typing-only: only Sakura typed into from outside, without and with an empty plug (to compare
// Sakura versions).
const typingOnly = process.argv.includes('--typing-only');
const sakuraVersion = spawnSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    `(Get-Item -LiteralPath '${SAKURA_EXE.replace(/'/g, "''")}').VersionInfo.FileVersion`,
  ],
  { encoding: 'utf8' },
).stdout.trim();
log(`## Plug memory on ${os.version()} (${os.release()}), Sakura Editor ${sakuraVersion}`);
if (!typingOnly) measureEngines();
for (const variant of typingOnly ? ['none', 'empty-plug'] : ['none', 'empty-plug', 'plugin'])
  await measureTyping(variant);
if (!typingOnly) await measureMacro('empty-plug');
fs.rmSync(work, { recursive: true, force: true });
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report.join('\n') + '\n');
