// End-to-end test of the built handlers (dist/sakura-md/*.js) in a real Sakura Editor: each
// handler runs in Sakura's WSH host against a real document through the real Editor object.
// A macro started with `sakura.exe -M` has no plugin context, so the objects Sakura provides to
// plugins alone (Outline, Plugin) are stood in for, except for the SmartIndent plug: its test
// installs the plugin in a profile of its own and lets Sakura run the plug.
//
//   npm run build && node scripts/test-sakura.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { createBlockParser, createParser, parse } from '../src/core/markdown.js';
import { continuationEdit } from '../src/core/list-continuation.js';
import { extractHeadings } from '../src/core/outline.js';
import { formatTable, splitRow } from '../src/core/table.js';
import { mapLine, renderReader } from '../src/core/reader.js';
import { parseSession, pathKey } from '../src/core/reader-session.js';
import {
  createSakuraProfile,
  es3Literal,
  runSakuraMacro,
  SAKURA_EXE,
  sakuraProfileFolder,
  TEST_PROFILE,
  waitForProfileExit,
} from './lib/hosts.mjs';
import { MESSAGES, PLUGIN_FOLDER, PLUGIN_ID } from './lib/plugin-files.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = path.join(ROOT, 'dist/sakura-md');
// Sakura keeps a document's path as its long file name (CEditDoc::SetFilePathAndIcon), while
// os.tmpdir() can be an 8.3 short path (as on GitHub's Windows runners). realpath gives the long
// form, so paths reported by Sakura can be compared with the ones the test builds.
const work = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'sakura-md-e2e-')));
const resultFile = path.join(work, 'result.txt');

function handler(file) {
  const code = fs.readFileSync(path.join(PLUGIN, file), 'utf8');
  // The handler is an IIFE; wrapping it lets a macro run it several times.
  return `function runHandler() {\n${code}\n}`;
}

const WRITE_RESULT = `
function writeResult(lines) {
  var fso = new ActiveXObject('Scripting.FileSystemObject');
  var file = fso.CreateTextFile(RESULT_FILE, true, true);
  for (var i = 0; i < lines.length; i++) file.WriteLine(lines[i]);
  file.WriteLine('END');
  file.Close();
}
function documentLines() {
  var lines = [];
  for (var i = 1; i <= Editor.GetLineCount(0); i++) lines.push(escape(Editor.GetLineStr(i)));
  return lines.join(' ');
}`;

async function testOutline() {
  const doc = path.join(work, 'outline.md');
  fs.copyFileSync(path.join(ROOT, 'test/fixtures/outline.md'), doc);
  const macro = [
    `var RESULT_FILE = ${es3Literal(resultFile)};`,
    WRITE_RESULT,
    'var CALLS = [];',
    'var Outline = {',
    "  SetTitle: function (title) { CALLS.push('SetTitle ' + title); },",
    "  SetListType: function (type) { CALLS.push('SetListType ' + type); },",
    "  AddFuncInfo2: function (line, column, text, depth) { CALLS.push(['AddFuncInfo2', line, column, escape(text), depth].join(' ')); }",
    '};',
    handler('outline.js'),
    'runHandler();',
    'writeResult(CALLS);',
    'Editor.WinClose();',
  ].join('\n');
  const macroFile = path.join(work, 'outline.macro.js');
  fs.writeFileSync(macroFile, macro);
  const calls = await runSakuraMacro(macroFile, resultFile, { documentFile: doc });

  const expected = ['SetTitle Markdown', 'SetListType 100'];
  for (const h of extractHeadings(parse(createParser(), fs.readFileSync(doc, 'utf8')))) {
    expected.push(['AddFuncInfo2', h.line, 1, escape(h.text), h.depth].join(' '));
  }
  assert.deepEqual(calls, expected);
  console.log(`outline.js: ${calls.length - 2} headings as expected`);
}

async function testFormatTable(eol) {
  const source = fs.readFileSync(path.join(ROOT, 'test/fixtures/tables.md'), 'utf8').replace(/\r?\n/g, eol);
  const doc = path.join(work, `tables-${eol === '\r\n' ? 'crlf' : 'lf'}.md`);
  fs.writeFileSync(doc, source);
  const tables = parse(createParser(), source.replace(/\r\n/g, '\n'))
    .filter((t) => t.type === 'table_open')
    .map((t) => t.meta.rows);
  const cells = [...new Set(tables.flatMap((rows) => rows.flatMap((row) => splitRow(row.text))))];
  // The cursor goes on the last row of each table; tables are formatted from the bottom up so
  // that earlier line numbers stay valid. Line 1 (a heading) is outside every table.
  const cursorLines = tables.map((rows) => rows[rows.length - 1].line + 1).reverse();

  const macro = [
    `var RESULT_FILE = ${es3Literal(resultFile)};`,
    `var CELLS = ${es3Literal(cells)};`,
    `var CURSOR_LINES = ${es3Literal(cursorLines)};`,
    `var MESSAGES = ${es3Literal(MESSAGES.ja.strings)};`,
    WRITE_RESULT,
    'var Plugin = { GetString: function (n) { return MESSAGES[n - 1]; } };',
    handler('format-table.js'),
    'var out = [];',
    "for (var i = 0; i < CELLS.length; i++) out.push('WIDTH ' + escape(CELLS[i]) + ' ' + Editor.GetStrWidth(CELLS[i]));",
    "out.push('ORIGINAL ' + documentLines());",
    'Editor.MoveCursor(1, 1, 0);',
    'runHandler();',
    "out.push('OUTSIDE ' + documentLines());",
    'for (var j = 0; j < CURSOR_LINES.length; j++) {',
    '  Editor.MoveCursor(CURSOR_LINES[j], 1, 0);',
    '  runHandler();',
    "  out.push('CURSOR ' + CURSOR_LINES[j] + ' ' + Editor.ExpandParameter('$y'));",
    '}',
    "out.push('FORMATTED ' + documentLines());",
    'Editor.MoveCursor(CURSOR_LINES[0], 1, 0);',
    'runHandler();',
    "out.push('AGAIN ' + documentLines());",
    'Editor.Undo();',
    "out.push('UNDO1 ' + documentLines());",
    'Editor.Redo();',
    'Editor.FileSave();',
    'writeResult(out);',
    'Editor.WinClose();',
  ].join('\n');
  const macroFile = path.join(work, 'format-table.macro.js');
  fs.writeFileSync(macroFile, macro);
  const lines = await runSakuraMacro(macroFile, resultFile, { documentFile: doc });
  const record = (tag) => lines.filter((line) => line.startsWith(tag + ' ')).map((line) => line.slice(tag.length + 1));
  const docLines = (tag) => record(tag)[0].split(' ').map(unescape);

  const widths = new Map(record('WIDTH').map((entry) => [unescape(entry.split(' ')[0]), Number(entry.split(' ')[1])]));
  const width = (text) => {
    assert.ok(widths.has(text), `no width measured for ${JSON.stringify(text)}`);
    return widths.get(text);
  };
  const original = source.split(eol);
  if (original[original.length - 1] === '') original.pop();
  const expected = [...original];
  for (const rows of [...tables].reverse()) {
    expected.splice(rows[0].line, rows.length, ...formatTable(rows, width));
  }
  const withEol = (list) => list.map((line, i) => line + (i < list.length - 1 || source.endsWith(eol) ? eol : ''));

  assert.deepEqual(docLines('ORIGINAL'), withEol(original), 'document as Sakura reads it');
  assert.deepEqual(docLines('OUTSIDE'), withEol(original), 'cursor outside a table changes nothing');
  for (const entry of record('CURSOR')) {
    const [before, after] = entry.split(' ');
    assert.equal(after, before, 'the cursor stays on its row');
  }
  assert.deepEqual(docLines('FORMATTED'), withEol(expected), 'formatted document');
  assert.deepEqual(docLines('AGAIN'), withEol(expected), 'formatting twice is a no-op');
  // Tables were formatted bottom-up, so the last edit is the first table; the final run on it
  // changed nothing and must not have added an undo step.
  const afterUndo = [...expected];
  const lastEdited = tables[0];
  afterUndo.splice(
    lastEdited[0].line,
    lastEdited.length,
    ...original.slice(lastEdited[0].line, lastEdited[0].line + lastEdited.length),
  );
  assert.deepEqual(docLines('UNDO1'), withEol(afterUndo), 'one undo restores exactly the last formatted table');
  assert.equal(fs.readFileSync(doc, 'utf8'), withEol(expected).join(''), 'saved file keeps its line endings');
  console.log(`format-table.js (${eol === '\r\n' ? 'CRLF' : 'LF'}): ${tables.length} tables as expected`);
}

/** UTF-16 LE text with a byte order mark, as the reader view writes its files. */
function readUtf16(file) {
  const bytes = fs.readFileSync(file);
  assert.deepEqual([...bytes.subarray(0, 2)], [0xff, 0xfe], `${file} starts with a UTF-16 LE BOM`);
  return bytes.subarray(2).toString('utf16le');
}

async function testReader() {
  const doc = path.join(work, 'reader.md');
  fs.copyFileSync(path.join(ROOT, 'test/fixtures/reader.md'), doc);
  const source = fs.readFileSync(doc, 'utf8');
  const tokens = parse(createParser(), source);

  // Which strings the renderer measures does not depend on the widths, so record them with any
  // width, measure them in Sakura, and render the expected text with Sakura's widths.
  const measured = new Set();
  renderReader(tokens, (text) => (measured.add(text), 1));
  const strings = [...measured];

  const tableLine = source.split('\n').findIndex((line) => line.startsWith('| りんご')) + 1;
  const quoteHeadingLine = source.split('\n').indexOf('## 引用とコード') + 1;
  const macro = [
    `var RESULT_FILE = ${es3Literal(resultFile)};`,
    `var STRINGS = ${es3Literal(strings)};`,
    `var MESSAGES = ${es3Literal(MESSAGES.ja.strings)};`,
    WRITE_RESULT,
    'var Plugin = { GetString: function (n) { return MESSAGES[n - 1]; } };',
    handler('reader.js'),
    'var out = [];',
    "function state(tag) { out.push(tag + ' ' + [escape(Editor.GetFilename()), Editor.GetCharCode(), Editor.ExpandParameter('${R?view$:protected$:edit$} ${U?modified$:clean$} $y $x')].join(' ')); }",
    "for (var i = 0; i < STRINGS.length; i++) out.push('WIDTH ' + escape(STRINGS[i]) + ' ' + Editor.GetStrWidth(STRINGS[i]));",
    `Editor.MoveCursor(${tableLine}, 3, 0);`,
    "state('SOURCE');",
    'runHandler();',
    "state('READER');",
    "out.push('READERDOC ' + documentLines());",
    // Move in the reader view, then switch back: the document opens at the block shown.
    'var readerTarget = 0;',
    `for (var l = 1; l <= Editor.GetLineCount(0); l++) if (Editor.GetLineStr(l).indexOf(${es3Literal('## 引用とコード')}) === 0) readerTarget = l;`,
    'Editor.MoveCursor(readerTarget, 1, 0);',
    'runHandler();',
    "state('BACK_MOVED');",
    // Switch to the reader view and straight back: the cursor returns where it was.
    `Editor.MoveCursor(${tableLine}, 3, 0);`,
    'runHandler();',
    'runHandler();',
    "state('BACK_UNMOVED');",
    // An unsaved change keeps the document open.
    "Editor.InsText('x');",
    'runHandler();',
    "state('MODIFIED');",
    'Editor.Undo();',
    "if (Editor.ExpandParameter('${U?1$:0$}') === '1') Editor.FileSave();",
    'writeResult(out);',
    'Editor.WinClose();',
  ].join('\n');
  const macroFile = path.join(work, 'reader.macro.js');
  fs.writeFileSync(macroFile, macro);
  const lines = await runSakuraMacro(macroFile, resultFile, { documentFile: doc });
  const record = (tag) => lines.filter((line) => line.startsWith(tag + ' ')).map((line) => line.slice(tag.length + 1));
  const stateOf = (tag) => {
    const [file, code, mode, modified, line, column] = record(tag)[0].split(' ');
    return { file: unescape(file), code: Number(code), mode, modified, line: Number(line), column: Number(column) };
  };

  const widths = new Map(record('WIDTH').map((entry) => [unescape(entry.split(' ')[0]), Number(entry.split(' ')[1])]));
  const rendered = renderReader(tokens, (text) => widths.get(text));
  const readerLine = mapLine(rendered.anchors, tableLine - 1, 'source') + 1;

  const sourceState = stateOf('SOURCE');
  assert.equal(sourceState.file.toLowerCase(), doc.toLowerCase());
  assert.deepEqual([sourceState.mode, sourceState.line, sourceState.column], ['edit', tableLine, 3]);

  const reader = stateOf('READER');
  const folder = path.join(path.dirname(reader.file));
  assert.equal(path.basename(reader.file), 'reader.md.mdreader');
  assert.equal(path.basename(folder), pathKey(sourceState.file), 'folder named after the document path');
  assert.deepEqual([reader.code, reader.mode, reader.line], [3, 'view', readerLine], 'UTF-16, view mode, at the block');
  const expectedText = rendered.lines.join('\r\n') + '\r\n';
  assert.equal(readUtf16(reader.file), expectedText, 'reader file');
  assert.deepEqual(
    record('READERDOC')[0].split(' ').map(unescape),
    expectedText.split(/(?<=\r\n)/),
    'reader view as Sakura shows it',
  );
  const session = parseSession(readUtf16(path.join(folder, 'session.txt')));
  assert.deepEqual(
    { ...session, source: session.source.toLowerCase() },
    {
      source: doc.toLowerCase(),
      charCode: sourceState.code,
      viewMode: false,
      cursorLine: tableLine,
      cursorColumn: 3,
      readerLine,
      anchors: rendered.anchors,
    },
  );

  const readerTarget = rendered.lines.indexOf('## 引用とコード') + 1;
  const moved = stateOf('BACK_MOVED');
  assert.equal(moved.file.toLowerCase(), doc.toLowerCase());
  assert.deepEqual(
    [moved.code, moved.mode, moved.modified, moved.line, moved.column],
    [sourceState.code, 'edit', 'clean', mapLine(rendered.anchors, readerTarget - 1, 'line') + 1, 1],
  );
  assert.equal(moved.line, quoteHeadingLine, 'back at the heading shown in the reader view');

  const unmoved = stateOf('BACK_UNMOVED');
  assert.deepEqual([unmoved.file.toLowerCase(), unmoved.line, unmoved.column], [doc.toLowerCase(), tableLine, 3]);

  const modified = stateOf('MODIFIED');
  assert.deepEqual([modified.file.toLowerCase(), modified.modified], [doc.toLowerCase(), 'modified']);
  assert.equal(fs.readFileSync(doc, 'utf8'), source, 'the document file is never written');

  fs.rmSync(folder, { recursive: true, force: true });
  console.log(`reader.js: ${rendered.lines.length} reader lines, switched to the reader view and back`);
}

/** Sections of an INI file as Sakura reads and writes it (UTF-8 with a BOM), each a Map. */
function readIni(file) {
  const sections = new Map();
  let current;
  for (const line of fs
    .readFileSync(file, 'utf8')
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)) {
    if (line === '' || line.startsWith(';')) continue;
    const section = /^\[(.+)\]$/.exec(line);
    if (section) sections.set(section[1], (current = new Map()));
    else if (current) current.set(line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1));
  }
  return sections;
}

/**
 * Imports a reader type file the way the README tells users to (タイプ別設定一覧 → インポート →
 * 新規追加 → OK, driven by scripts/lib/import-type.ps1), then checks that the added type holds
 * every setting the file has.
 */
function testReaderTypeImport(file) {
  // A profile of its own, started empty: every import adds a type to it.
  const profile = `${TEST_PROFILE}-import`;
  const profileDir = sakuraProfileFolder(profile);
  fs.rmSync(profileDir, { recursive: true, force: true });
  const macroFile = path.join(work, 'type-list.macro.js');
  fs.writeFileSync(macroFile, 'Editor.TypeList();\r\nEditor.WinClose();\r\n');
  const typeFile = path.join(PLUGIN, file);
  const output = execFileSync(
    'powershell.exe',
    [
      ...['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass'],
      ...['-File', path.join(ROOT, 'scripts/lib/import-type.ps1')],
      ...['-SakuraExe', SAKURA_EXE, '-ProfileName', profile, '-MacroFile', macroFile, '-TypeFile', typeFile],
    ],
    { encoding: 'utf8', timeout: 180000 },
  );

  const ini = readIni(path.join(profileDir, 'sakura.ini'));
  const added = ini.get(`Types(${Number(ini.get('Other').get('nTypesCount')) - 1})`);
  for (const [key, value] of readIni(typeFile).get('Types')) {
    // The first value of nInts is the type's index, which becomes the index of the added type.
    const withoutIndex = (ints) => ints.slice(ints.indexOf(','));
    // Sakura's message after the import tells why a setting could be missing.
    const message = `${key} (Sakura said: ${output.trim()})`;
    if (key === 'nInts') assert.equal(withoutIndex(added.get(key)), withoutIndex(value), message);
    else assert.equal(added.get(key), value, message);
  }
  fs.rmSync(profileDir, { recursive: true, force: true });
  console.log(`${file}: imported as the type "${added.get('szTypeName')}" for .${added.get('szTypeExts')} files`);
}

/** Changes values of an INI file as Sakura writes it; every key must be there already. */
function setIni(file, changes) {
  const text = fs.readFileSync(file, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const missing = new Set(
    Object.entries(changes).flatMap(([section, values]) => Object.keys(values).map((key) => `[${section}] ${key}`)),
  );
  let section = '';
  const lines = text.split(eol).map((line) => {
    const header = /^\ufeff?\[(.+)\]$/.exec(line);
    if (header) section = header[1];
    const key = line.slice(0, line.indexOf('='));
    if (header || !changes[section] || !Object.hasOwn(changes[section], key)) return line;
    missing.delete(`[${section}] ${key}`);
    return `${key}=${changes[section][key]}`;
  });
  assert.deepEqual([...missing], [], `keys in ${file}`);
  fs.writeFileSync(file, lines.join(eol));
}

/** The type Sakura uses for files with an extension: the type that lists it, else the first. */
function typeOfExtension(ini, extension) {
  for (let i = 0; i < Number(ini.get('Other').get('nTypesCount')); i++) {
    const extensions = (ini.get(`Types(${i})`).get('szTypeExts') ?? '').split(/[\s,;]+/);
    if (extensions.includes(extension)) return i;
  }
  return 0;
}

/** Lines and cursor recorded by the macro: "TAG line $y $x escaped-lines". */
function editorState(entry) {
  const [line, y, x, ...rest] = entry.split(' ');
  const lines = rest
    .join(' ')
    .split(' ')
    .map((l) => unescape(l).replace(/\r\n$|\r$|\n$/, ''));
  return { line: Number(line), cursor: [Number(y), Number(x)], lines };
}

/**
 * Installs the built plugin in a profile of its own as the README tells users to (the plugin
 * folder, the plugin enabled and added in 共通設定 → プラグイン, and the plugin's スマートインデント
 * in the type settings of .md files), then presses Enter at the end of every line of
 * test/fixtures/lists.md. Sakura runs the real SmartIndent plug, so nothing is stood in for.
 */
async function testListContinuation() {
  const profile = `${TEST_PROFILE}-plugin`;
  const profileDir = await createSakuraProfile(profile, work);
  const iniFile = path.join(profileDir, 'sakura.ini');
  const type = typeOfExtension(readIni(iniFile), 'md');
  setIni(iniFile, {
    Plugin: { EnablePlugin: 1, 'P[00].Name': PLUGIN_FOLDER, 'P[00].Id': PLUGIN_ID },
    // The SmartIndent plug of the plugin in row 0: F_PLUGCOMMAND_FIRST (20000), as numbered by
    // CPlug::GetPluginFunctionCode (sakura_core/plugin/CPlugin.h).
    [`Types(${type})`]: { nSmartIndent: 20000 },
  });
  fs.cpSync(PLUGIN, path.join(profileDir, 'plugins', PLUGIN_FOLDER), { recursive: true });

  const doc = path.join(work, 'lists.md');
  fs.copyFileSync(path.join(ROOT, 'test/fixtures/lists.md'), doc);
  const source = fs.readFileSync(doc, 'utf8');
  const original = source.split('\n');
  original.pop();
  const macro = [
    `var RESULT_FILE = ${es3Literal(resultFile)};`,
    WRITE_RESULT,
    'var out = [];',
    "function state(tag, line) { out.push(tag + ' ' + line + ' ' + Editor.ExpandParameter('$y $x') + ' ' + documentLines()); }",
    'function lineEnd(line) { Editor.MoveCursor(line, Editor.GetLineStr(line).replace(/[\\r\\n]+$/, "").length + 1, 0); }',
    'var count = Editor.GetLineCount(0);',
    'for (var i = 1; i <= count; i++) {',
    '  lineEnd(i);',
    '  var start = new Date().getTime();',
    '  Editor.Char(13);',
    "  out.push('TIME ' + (new Date().getTime() - start));",
    "  state('AFTER', i);",
    '  Editor.Undo();',
    "  state('UNDO1', i);",
    '  Editor.Undo();',
    "  state('UNDO2', i);",
    '}',
    // Other characters leave the document to Sakura.
    'lineEnd(3);',
    'Editor.Char(97);',
    "state('CHAR', 3);",
    'Editor.Undo();',
    "if (Editor.ExpandParameter('${U?1$:0$}') === '1') Editor.FileSave();",
    'writeResult(out);',
    'Editor.WinClose();',
  ].join('\n');
  const macroFile = path.join(work, 'list-continuation.macro.js');
  fs.writeFileSync(macroFile, macro);
  const lines = await runSakuraMacro(macroFile, resultFile, { documentFile: doc, profile, timeoutMs: 300000 });
  await waitForProfileExit(profile);
  fs.rmSync(profileDir, { recursive: true, force: true });

  const record = (tag) => lines.filter((line) => line.startsWith(tag + ' ')).map((line) => line.slice(tag.length + 1));
  const states = (tag) => record(tag).map(editorState);
  const after = states('AFTER');
  const undo1 = states('UNDO1');
  const undo2 = states('UNDO2');
  assert.equal(after.length, original.length, 'Enter pressed on every line');
  const blockParser = createBlockParser();
  let edits = 0;
  for (let i = 0; i < original.length; i++) {
    const at = `Enter at the end of line ${i + 1} ${JSON.stringify(original[i])}`;
    assert.deepEqual(undo2[i].lines, original, `${at}: two undos restore the document`);
    // The plug edits in an undo step of its own, after the line break: one undo shows the
    // document as the plug saw it, unless the plug changed nothing.
    const changed = !isDeepStrictEqual(undo1[i].lines, original);
    const entered = changed ? undo1[i].lines : after[i].lines;
    // What Sakura's Enter did: a line after the cursor's line with the automatic indentation.
    const indentation = entered[i + 1];
    assert.deepEqual([...entered.slice(0, i + 1), ...entered.slice(i + 2)], original, `${at}: one new line`);
    assert.match(indentation, /^[ \t\u3000]*$/, `${at}: the new line holds only indentation`);

    const edit = continuationEdit(parse(blockParser, entered.join('\n')), entered, i + 1, indentation.length);
    if (edit === null) {
      assert.equal(changed, false, `${at}: no edit expected`);
      assert.deepEqual(after[i].cursor, [i + 2, indentation.length + 1], `${at}: cursor`);
      continue;
    }
    edits++;
    assert.equal(changed, true, `${at}: an edit expected`);
    const text =
      entered[edit.fromLine].slice(0, edit.fromColumn) + edit.text + entered[edit.toLine].slice(edit.toColumn);
    const expected = [...entered.slice(0, edit.fromLine), text, ...entered.slice(edit.toLine + 1)];
    assert.deepEqual(after[i].lines, expected, at);
    assert.deepEqual(after[i].cursor, [edit.fromLine + 1, edit.fromColumn + edit.text.length + 1], `${at}: cursor`);
  }
  const typed = states('CHAR')[0];
  const withA = [...original];
  withA[2] += 'a';
  assert.deepEqual(typed.lines, withA, 'another character only inserts itself');
  assert.equal(fs.readFileSync(doc, 'utf8'), source, 'the document is restored');

  const times = record('TIME').map(Number);
  const average = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
  console.log(
    `smart-indent.js: Enter on ${original.length} lines, ${edits} list continuations as expected, ` +
      `${average} ms per Enter on average, ${Math.max(...times)} ms at most`,
  );
}

console.log(`Sakura Editor: ${SAKURA_EXE}`);
await testOutline();
await testFormatTable('\r\n');
await testFormatTable('\n');
await testReader();
testReaderTypeImport('reader-type.ini');
testReaderTypeImport('reader-type.en.ini');
await testListContinuation();
fs.rmSync(work, { recursive: true, force: true });
