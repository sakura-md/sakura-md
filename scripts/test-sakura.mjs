// End-to-end test of the built handlers (dist/sakura-md/*.js) in a real Sakura Editor: each
// handler runs in Sakura's WSH host against a real document through the real Editor object.
// Only the objects Sakura provides to plugins alone (Outline, Plugin) are stood in for, because
// a macro started with `sakura.exe -M` has no plugin context.
//
//   npm run build && node scripts/test-sakura.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createParser, parse } from '../src/core/markdown.js';
import { extractHeadings } from '../src/core/outline.js';
import { formatTable, splitRow } from '../src/core/table.js';
import { mapLine, renderReader } from '../src/core/reader.js';
import { parseSession, pathKey } from '../src/core/reader-session.js';
import { es3Literal, runSakuraMacro, SAKURA_EXE, TEST_PROFILE } from './lib/hosts.mjs';
import { MESSAGES } from './lib/plugin-files.mjs';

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

// Texts of Sakura's Japanese UI (sakura_core/sakura_rc.rc) that scripts/lib/import-type.ps1 looks for.
const IMPORT_UI = {
  TypeListTitle: 'タイプ別設定一覧',
  ImportButton: 'インポート(&I)',
  ConfirmTitle: 'インポート確認',
  AddNewButton: '新規追加(&A)',
  MacroRunningText: 'マクロ実行中',
};

/**
 * Imports a reader type file the way the README tells users to (タイプ別設定一覧 → インポート →
 * 新規追加 → OK), then checks that the added type holds every setting the file has.
 */
function testReaderTypeImport(file) {
  // A profile of its own, started empty: every import adds a type to it.
  const profile = `${TEST_PROFILE}-import`;
  const profileDir = path.join(process.env.APPDATA, 'sakura', profile);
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
      ...Object.entries(IMPORT_UI).flatMap(([name, text]) => [`-${name}`, text]),
    ],
    { encoding: 'utf8', timeout: 180000 },
  );
  assert.match(output, /ファイルをインポートしました。/, `Sakura reports the import:\n${output}`);

  const ini = readIni(path.join(profileDir, 'sakura.ini'));
  const added = ini.get(`Types(${Number(ini.get('Other').get('nTypesCount')) - 1})`);
  for (const [key, value] of readIni(typeFile).get('Types')) {
    // The first value of nInts is the type's index, which becomes the index of the added type.
    const withoutIndex = (ints) => ints.slice(ints.indexOf(','));
    if (key === 'nInts') assert.equal(withoutIndex(added.get(key)), withoutIndex(value), key);
    else assert.equal(added.get(key), value, key);
  }
  fs.rmSync(profileDir, { recursive: true, force: true });
  console.log(`${file}: imported as the type "${added.get('szTypeName')}" for .${added.get('szTypeExts')} files`);
}

console.log(`Sakura Editor: ${SAKURA_EXE}`);
await testOutline();
await testFormatTable('\r\n');
await testFormatTable('\n');
await testReader();
testReaderTypeImport('reader-type.ini');
testReaderTypeImport('reader-type.en.ini');
fs.rmSync(work, { recursive: true, force: true });
