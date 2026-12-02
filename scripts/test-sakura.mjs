// End-to-end test of the built handlers (dist/sakura-md/*.js) in a real Sakura Editor: each
// handler runs in Sakura's WSH host against a real document through the real Editor object.
// Only the objects Sakura provides to plugins alone (Outline, Plugin) are stood in for, because
// a macro started with `sakura.exe -M` has no plugin context.
//
//   npm run build && node scripts/test-sakura.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createParser, parse } from '../src/core/markdown.js';
import { extractHeadings } from '../src/core/outline.js';
import { formatTable, splitRow } from '../src/core/table.js';
import { es3Literal, runSakuraMacro, SAKURA_EXE } from './lib/hosts.mjs';
import { MESSAGES } from './lib/plugin-files.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = path.join(ROOT, 'dist/sakura-md');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sakura-md-e2e-'));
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

console.log(`Sakura Editor: ${SAKURA_EXE}`);
await testOutline();
await testFormatTable('\r\n');
await testFormatTable('\n');
fs.rmSync(work, { recursive: true, force: true });
