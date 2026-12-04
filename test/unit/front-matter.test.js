import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createParser, parse } from '../../src/core/markdown.js';
import { extractHeadings } from '../../src/core/outline.js';
import { renderReader } from '../../src/core/reader.js';

const parser = createParser();
const tokens = (markdown) => parse(parser, markdown);
const frontMatterOf = (markdown) => tokens(markdown).filter((token) => token.type === 'front_matter');
const isFrontMatter = (markdown) => frontMatterOf(markdown).length === 1;

test('front matter is one block with the YAML text, not a setext heading (#4)', () => {
  const markdown = '---\ntitle: Hello\ntags: [a]\n---\n\n# Body\n';
  const [token] = frontMatterOf(markdown);
  assert.deepEqual(
    { content: token.content, map: token.map, block: token.block },
    { content: 'title: Hello\ntags: [a]\n', map: [0, 4], block: true },
  );
  assert.deepEqual(extractHeadings(tokens(markdown)), [{ line: 6, level: 1, depth: 0, text: 'Body' }]);
  assert.equal(parser.render(markdown), '<h1>Body</h1>\n');
});

test('fixture: YAML comments and table-like lines in front matter are not Markdown', () => {
  const markdown = fs.readFileSync(new URL('../fixtures/front-matter.md', import.meta.url), 'utf8');
  assert.deepEqual(extractHeadings(tokens(markdown)), [
    { line: 10, level: 1, depth: 0, text: '本文の見出し' },
    { line: 16, level: 2, depth: 1, text: '区切り線の後の見出し' },
  ]);
  assert.deepEqual(
    tokens(markdown)
      .filter((token) => token.type === 'table_open')
      .map((token) => token.map),
    [[17, 20]],
    'only the table after the front matter (0-based lines 17 to 19)',
  );
});

test('closing line: --- or ..., trailing spaces and tabs allowed on both delimiters', () => {
  assert.ok(isFrontMatter('---\na: 1\n...\n'));
  assert.ok(isFrontMatter('--- \t\na: 1\n---  \n'));
  assert.ok(isFrontMatter('---\n---\n'), 'empty front matter');
  assert.ok(isFrontMatter('---\na: 1\n---'), 'no line ending at the end');
  assert.equal(frontMatterOf('---\r\na: 1\r\n---\r\n# x\r\n')[0].content, 'a: 1\n');
});

test('not front matter: unclosed, not on the first line, indented, other delimiters', () => {
  const notFrontMatter = {
    'unclosed: a thematic break': '---\n\n# Title\n',
    'not the first line': '\n---\na: 1\n---\n',
    'indented opening': ' ---\na: 1\n---\n',
    'indented closing': '---\na: 1\n ---\n',
    'four hyphens': '----\na: 1\n----\n',
    'text after the marker': '--- a\nb: 1\n---\n',
    'TOML delimiters': '+++\na = 1\n+++\n',
    'inside a block quote': '> ---\n> a: 1\n> ---\n',
    'inside a list item': '- ---\n  a: 1\n  ---\n',
  };
  for (const [name, markdown] of Object.entries(notFrontMatter)) {
    assert.equal(isFrontMatter(markdown), false, name);
  }
  assert.deepEqual(
    extractHeadings(tokens('---\n\n# Title\n')).map((h) => h.text),
    ['Title'],
    'an unclosed --- does not hide the document',
  );
});

test('the reader view leaves front matter out and maps lines after it', () => {
  const rendered = renderReader(tokens('---\ntitle: Hello\n---\n\n# Body\n\ntext\n'), (text) => text.length);
  assert.deepEqual(rendered.lines, ['# Body', '', 'text']);
  assert.deepEqual(rendered.anchors, [
    { source: 4, line: 0 },
    { source: 6, line: 2 },
  ]);
});
