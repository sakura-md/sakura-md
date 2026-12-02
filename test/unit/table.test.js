import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import prettier from 'prettier';
import stringWidth from 'string-width';
import { createParser, parse } from '../../src/core/markdown.js';
import { findTableAt, formatTable, splitRow } from '../../src/core/table.js';

const parser = createParser();
const tablesOf = (markdown) =>
  parse(parser, markdown)
    .filter((t) => t.type === 'table_open')
    .map((t) => t.meta.rows);
const format = (markdown, width = stringWidth) => formatTable(tablesOf(markdown)[0], width).join('\n') + '\n';

// Prettier is the reference for the output style. Each input is a document that is just one
// table, so Prettier's output is exactly the formatted table.
const PRETTIER_CASES = {
  basic: '|a|b|\n|-|:-:|\n|1|22|\n',
  alignments: '| a | b | c | d |\n|---|:--|--:|:-:|\n| 1 | 2 | 3 | 4 |\n',
  centerOdd: '| a | b |\n|:-:|:-:|\n| 1234 | 12345 |\n',
  eastAsianWide: '| 名前 | 値 |\n|:--|--:|\n| りんご | 100 |\n| apple | 5 |\n',
  noOuterPipes: 'a | b\n--- | ---\n1 | 2\n',
  escapedPipes: '| a | b |\n|---|---|\n| x \\| y | `c\\|d` |\n',
  extraAndMissingCells: '| a | b |\n|---|---|\n| 1 | 2 | 3 |\n| 4 |\n',
  emptyCells: '|   | b |\n|---|---|\n|  | 2 |\n',
  rowWithoutCells: '| a | b |\n|---|---|\n|\n| 1 | 2 |\n',
  headerOnly: '| ヘッダー | だけ |\n|---|---|\n',
  blockquote: '> | a | b |\n> |---|---|\n> | 1 | 2 |\n',
  blockquoteWithoutSpace: '>| a | b |\n>|---|---|\n>| 1 | 2 |\n',
  trailingBackslash: '| a | b |\n|---|---|\n| 1\\ | 2 |\n',
  alreadyFormatted: '| a   | b   |\n| --- | --- |\n| 1   | 2   |\n',
};

for (const [name, markdown] of Object.entries(PRETTIER_CASES)) {
  test(`same output as Prettier: ${name}`, async () => {
    const expected = await prettier.format(markdown, { parser: 'markdown' });
    // Prettier normalizes ">" to "> "; the formatter keeps the header row's own prefix.
    const actual = name === 'blockquoteWithoutSpace' ? format(markdown).replace(/^>/gm, '> ') : format(markdown);
    assert.equal(actual, expected);
  });
}

test('a table in a list item keeps the list indentation', () => {
  assert.equal(
    formatTable(tablesOf('- item\n\n  | a | b |\n  |---|---|\n  | 1 | 2 |\n')[0], stringWidth).join('\n'),
    '  | a   | b   |\n  | --- | --- |\n  | 1   | 2   |',
  );
});

test('every row gets the header row prefix', () => {
  assert.equal(
    formatTable(tablesOf('> | a | b |\n>  |---|---|\n> | 1 | 2 |\n')[0], stringWidth).join('\n'),
    '> | a   | b   |\n> | --- | --- |\n> | 1   | 2   |',
  );
});

test('the width function decides alignment, e.g. ambiguous-width characters as wide', () => {
  const wideAmbiguous = (text) => stringWidth(text, { ambiguousIsNarrow: false });
  // "○" counts 2, so it gets one space of padding to reach the minimum column width of 3.
  assert.equal(
    format('| ○ | b |\n|---|---|\n| 1 | 2 |\n', wideAmbiguous),
    '| ○  | b   |\n| --- | --- |\n| 1   | 2   |\n',
  );
  assert.equal(
    format('| ○○ | b |\n|---|---|\n| 1 | 2 |\n', wideAmbiguous),
    '| ○○ | b   |\n| ---- | --- |\n| 1    | 2   |\n',
  );
});

test('cell text is written back as is (no Markdown normalization, unlike Prettier)', () => {
  assert.equal(
    format('| *a* | __b__ |\n|---|---|\n| 1 | 2 |\n'),
    '| *a* | __b__ |\n| --- | ----- |\n| 1   | 2     |\n',
  );
});

test('splitRow follows markdown-it: a pipe after any backslash is escaped', () => {
  assert.deepEqual(splitRow('| a | b |'), ['a', 'b']);
  assert.deepEqual(splitRow('a | b'), ['a', 'b']);
  assert.deepEqual(splitRow('| x \\| y | z |'), ['x \\| y', 'z']);
  assert.deepEqual(splitRow('| x \\\\| y |'), ['x \\\\| y']);
  assert.deepEqual(splitRow('|'), []);
  assert.deepEqual(splitRow('| |'), ['']);
  assert.deepEqual(splitRow('||'), ['']);
});

test('findTableAt finds the table that contains a line, and only tables', () => {
  const markdown = fs.readFileSync(new URL('../fixtures/tables.md', import.meta.url), 'utf8');
  const tokens = parse(parser, markdown);
  const lines = markdown.split('\n');
  const basic = lines.indexOf('|a|b|');
  assert.deepEqual(
    findTableAt(tokens, basic + 2).map((row) => row.text),
    ['|a|b|', '|-|:-:|', '|1|22|'],
  );
  assert.equal(findTableAt(tokens, 0), null);
  assert.equal(findTableAt(tokens, basic - 1), null);
  assert.equal(
    findTableAt(tokens, lines.indexOf('|---|')),
    null,
    'a delimiter row with the wrong column count is not a table',
  );
});

test('row sources record the container prefix as written', () => {
  assert.deepEqual(tablesOf('>> | a |\n>> |---|\n')[0], [
    { line: 0, prefix: '>> ', text: '| a |' },
    { line: 1, prefix: '>> ', text: '|---|' },
  ]);
  assert.deepEqual(tablesOf('- x\n\n   | a |\n   |---|\n')[0][0], { line: 2, prefix: '   ', text: '| a |' });
});
