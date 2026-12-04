// Experiment: does a WSH plug leave memory and handles behind in Sakura Editor, and does typing
// slow down with it? Measures, each in a profile of its own:
//
//   none        no SmartIndent plug (baseline)
//   empty-plug  a SmartIndent plug whose script does nothing
//   plugin      the built plugin (dist/sakura-md), whose SmartIndent plug loads the Markdown
//               parser on Enter
//
// and, outside Sakura, empty JScript engines created one after another in Microsoft's
// ScriptControl (32-bit, like Sakura).
//
//   npm run build && node scripts/measure-plug-leak.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createSakuraProfile, es3Literal, runSakuraMacro, waitForProfileExit } from './lib/hosts.mjs';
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

const MACRO = (variant) => `
var out = [];
function mem() {
  var e = new Enumerator(GetObject('winmgmts:').ExecQuery("select CommandLine, PrivatePageCount, HandleCount from Win32_Process where Name='sakura.exe'"));
  for (; !e.atEnd(); e.moveNext()) {
    var p = e.item();
    var command = String(p.CommandLine);
    if (command.indexOf(${es3Literal(`sakura-md-leak-${variant}`)}) >= 0 && command.indexOf('-NOWIN') < 0) {
      return Math.round(p.PrivatePageCount / 1048576) + ' MB, ' + p.HandleCount + ' handles';
    }
  }
  return 'process not found';
}
function lineEnd(line) { Editor.MoveCursor(line, Editor.GetLineStr(line).replace(/[\\r\\n]+$/, '').length + 1, 0); }
function typing(count) {
  lineEnd(3);
  var start = new Date().getTime();
  for (var i = 0; i < count; i++) Editor.Char(97);
  var each = (new Date().getTime() - start) / count;
  for (var j = 0; j < count; j++) Editor.Undo();
  return Math.round(each * 10) / 10;
}
function enters(count) {
  var times = [];
  for (var i = 0; i < count; i++) {
    lineEnd(3);
    var start = new Date().getTime();
    Editor.Char(13);
    times.push(new Date().getTime() - start);
    Editor.Undo();
    Editor.Undo();
  }
  times.sort(function (a, b) { return a - b; });
  return times[Math.floor(times.length / 2)];
}
out.push('start: ' + mem());
for (var k = 1; k <= 4; k++) out.push('after ' + (k * 250) + ' keystrokes: ' + typing(250) + ' ms each, ' + mem());
for (var n = 1; n <= 4; n++) {
  var enter = enters(25);
  out.push('after ' + (n * 25) + ' more Enters (median ' + enter + ' ms): typing ' + typing(30) + ' ms each, ' + mem());
}
if (Editor.ExpandParameter('\${U?1$:0$}') === '1') Editor.FileSave();
var fso = new ActiveXObject('Scripting.FileSystemObject');
var file = fso.CreateTextFile(${es3Literal(resultFile)}, true, true);
for (var i = 0; i < out.length; i++) file.WriteLine(out[i]);
file.WriteLine('END');
file.Close();
Editor.WinClose();
`;

async function measureSakura(variant) {
  const profile = `sakura-md-leak-${variant}`;
  const profileDir = await createSakuraProfile(profile, work);
  const iniFile = path.join(profileDir, 'sakura.ini');
  if (variant !== 'none') {
    setIni(iniFile, 'Plugin', { EnablePlugin: 1, 'P[00].Name': PLUGIN_FOLDER, 'P[00].Id': PLUGIN_ID });
    // The SmartIndent plug of the plugin in row 0 (CPlug::GetPluginFunctionCode).
    setIni(iniFile, `Types(${markdownType(iniFile)})`, { nSmartIndent: 20000 });
    const pluginDir = path.join(profileDir, 'plugins', PLUGIN_FOLDER);
    fs.cpSync(path.join(ROOT, 'dist/sakura-md'), pluginDir, { recursive: true });
    if (variant === 'empty-plug') fs.writeFileSync(path.join(pluginDir, 'smart-indent.js'), 'var x = 1;\r\n');
  }
  const doc = path.join(work, `${variant}.md`);
  fs.copyFileSync(path.join(ROOT, 'test/fixtures/lists.md'), doc);
  const macroFile = path.join(work, `${variant}.macro.js`);
  fs.writeFileSync(macroFile, MACRO(variant));
  const lines = await runSakuraMacro(macroFile, resultFile, { documentFile: doc, profile, timeoutMs: 600000 });
  await waitForProfileExit(profile);
  fs.rmSync(profileDir, { recursive: true, force: true });
  log(`### Sakura Editor, ${variant}`);
  for (const line of lines) log(`- ${line}`);
}

function measureScriptControl() {
  const script = path.join(work, 'script-control.js');
  fs.writeFileSync(
    script,
    `
function mem() {
  var e = new Enumerator(GetObject('winmgmts:').ExecQuery("select CommandLine, PrivatePageCount, HandleCount from Win32_Process where Name='cscript.exe'"));
  for (; !e.atEnd(); e.moveNext()) {
    var p = e.item();
    if (String(p.CommandLine).indexOf('script-control.js') >= 0) return Math.round(p.PrivatePageCount / 1048576) + ' MB, ' + p.HandleCount + ' handles';
  }
  return 'process not found';
}
var out = ['engine: ' + ScriptEngine() + ' ' + ScriptEngineMajorVersion() + '.' + ScriptEngineMinorVersion() + '.' + ScriptEngineBuildVersion(), 'start: ' + mem()];
for (var n = 1; n <= 1000; n++) {
  var control = new ActiveXObject('MSScriptControl.ScriptControl');
  control.Language = 'JScript';
  control.AddCode('var x = 1;');
  control.Reset();
  control = null;
  if (n % 250 === 0) { CollectGarbage(); out.push('after ' + n + ' engines: ' + mem()); }
}
WScript.Echo(out.join('\\n'));
`,
  );
  const cscript = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'SysWOW64', 'cscript.exe');
  const run = spawnSync(cscript, ['//nologo', script], { encoding: 'utf8', timeout: 600000 });
  log('### ScriptControl (32-bit cscript), 1000 empty JScript engines');
  for (const line of `${run.stdout}${run.stderr}`.trim().split(/\r?\n/)) log(`- ${line}`);
}

log(`## Plug memory on ${os.version()} (${os.release()})`);
measureScriptControl();
for (const variant of ['none', 'empty-plug', 'plugin']) await measureSakura(variant);
fs.rmSync(work, { recursive: true, force: true });
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report.join('\n') + '\n');
