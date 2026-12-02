import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createParser, parse } from '../../src/core/markdown.js';
import { extractHeadings } from '../../src/core/outline.js';

const parser = createParser();
const headings = (markdown) => extractHeadings(parse(parser, markdown));

test('fixture: only real headings, with source lines, levels and tree depth', () => {
  const markdown = fs.readFileSync(new URL('../fixtures/outline.md', import.meta.url), 'utf8');
  assert.deepEqual(headings(markdown), [
    { line: 1, level: 1, depth: 0, text: 'サクラ Markdown' },
    { line: 5, level: 2, depth: 1, text: 'ATX 見出し' },
    { line: 7, level: 2, depth: 1, text: 'Setext 見出し' },
    { line: 10, level: 3, depth: 2, text: 'code と 強調 を含む見出し' },
    { line: 18, level: 2, depth: 1, text: '引用の中の見出し' },
    { line: 20, level: 4, depth: 2, text: 'レベルを飛ばした見出し' },
    { line: 24, level: 1, depth: 0, text: '二つ目のトップ' },
    { line: 26, level: 2, depth: 1, text: '子' },
  ]);
});

test('a skipped level nests one step', () => {
  assert.deepEqual(
    headings('# a\n\n### b\n\n## c\n').map((h) => h.depth),
    [0, 1, 1],
  );
});

test('a document that starts below level 1 still starts at depth 0', () => {
  assert.deepEqual(
    headings('### a\n\n## b\n\n### c\n').map((h) => h.depth),
    [0, 0, 1],
  );
});

test('heading text: entities decoded, images as alt text, links as their text, breaks as spaces', () => {
  assert.deepEqual(
    headings('# A &amp; B ![logo](x.png) [link](https://example.com)\n\nSetext\nline two\n===\n').map((h) => h.text),
    ['A & B logo link', 'Setext line two'],
  );
});

test('headings in lists and code are told apart', () => {
  assert.deepEqual(
    headings('- # in a list\n\n```md\n# in code\n```\n\n<div>\n# in HTML\n</div>\n').map((h) => h.text),
    ['in a list'],
  );
});

test('empty heading', () => {
  assert.deepEqual(headings('#\n'), [{ line: 1, level: 1, depth: 0, text: '' }]);
});
