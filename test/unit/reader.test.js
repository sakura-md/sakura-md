import { test } from 'node:test';
import assert from 'node:assert/strict';
import stringWidth from 'string-width';
import { createParser, parse } from '../../src/core/markdown.js';
import { mapLine, renderReader } from '../../src/core/reader.js';

const parser = createParser();

// Fonts differ in whether box-drawing characters and "•" (East Asian Width "ambiguous") take
// one column or two; Japanese fonts usually draw them two columns wide.
const narrow = (text) => stringWidth(text);
const wide = (text) => stringWidth(text, { ambiguousIsNarrow: false });

function render(markdown, width = narrow) {
  return renderReader(parse(parser, markdown), width).lines.join('\n');
}

function lines(...rows) {
  return rows.join('\n');
}

test('headings keep their level as # marks, blocks are separated by a blank line', () => {
  assert.equal(
    render('# Title\n\nSetext\n------\n\ntext\n\n###### Six\n'),
    lines('# Title', '', '## Setext', '', 'text', '', '###### Six'),
  );
});

test('paragraph line breaks are kept, inline markup is shown as glamour shows it without colors', () => {
  assert.equal(
    render('日本語の\n文章です。*強調* と **太字**、~~取消~~、`code`\\\n改行\n'),
    lines('日本語の', '文章です。*強調* と **太字**、~~取消~~、`code`', '改行'),
  );
  assert.equal(render('_em_ __strong__ ``a ` b``\n'), '*em* **strong** ``a ` b``');
  assert.equal(render('&copy; \\*not emphasis\\*\n'), '© *not emphasis*');
});

test('links show their text and then the URL; autolinks and images', () => {
  assert.equal(render('[docs](https://example.com/docs) here\n'), 'docs https://example.com/docs here');
  assert.equal(render('<https://example.com> <me@example.com>\n'), 'https://example.com me@example.com');
  assert.equal(render('![a cat](cat.png "title")\n'), 'Image: a cat → cat.png');
  assert.equal(render('[](https://example.com)\n'), 'https://example.com');
});

test('lists: bullets, numbering from the start number, nesting under the item text', () => {
  assert.equal(
    render('- one\n- two\n  - nested\n    more\n- three\n'),
    lines('• one', '• two', '  • nested', '    more', '• three'),
  );
  assert.equal(render('3. c\n4. d\n'), lines('3. c', '4. d'));
  assert.equal(render('- a\n\n- b\n\n  second paragraph\n'), lines('• a', '', '• b', '', '  second paragraph'));
  assert.equal(render('-\n- x\n'), lines('•', '• x'));
});

test('list continuation lines are indented by the bullet width of the font', () => {
  assert.equal(render('- one\n  two\n', wide), lines('• one', '   two'));
});

test('block quotes get a gutter, including their blank lines and nested blocks', () => {
  assert.equal(render('> quote\n> more\n>\n> - item\n'), lines('│ quote', '│ more', '│', '│ • item'));
  assert.equal(render('> outer\n>> inner\n'), lines('│ outer', '│', '│ │ inner'));
});

test('code blocks get a gutter and keep their text, blank lines and markup characters', () => {
  assert.equal(
    render('```js\nconst a = `x`;\n\n**not bold**\n```\n'),
    lines('┃ const a = `x`;', '┃', '┃ **not bold**'),
  );
  assert.equal(render('    indented\n'), '┃ indented');
  assert.equal(render('- item\n\n  ```\n  code\n  ```\n'), lines('• item', '', '  ┃ code'));
});

test('a thematic break is a rule of about 40 columns', () => {
  assert.equal(render('a\n\n---\n\nb\n'), lines('a', '', '─'.repeat(40), '', 'b'));
  assert.equal(render('***\n', wide), '─'.repeat(20));
});

test('HTML blocks are shown as written', () => {
  assert.equal(render('<div>\n*raw*\n</div>\n'), lines('<div>', '*raw*', '</div>'));
});

test('tables are drawn with box lines, aligned per column', () => {
  const table = '| Name | Qty |\n|:-----|----:|\n| りんご | 5 |\n| [kiwi](k.md) | 120 |\n';
  assert.equal(render(table), lines(' Name      │ Qty', '───────────┼─────', ' りんご    │   5', ' kiwi k.md │ 120'));
});

test('with two-column box characters, table columns are padded to whole box characters', () => {
  const table = '| a | bb |\n|:-:|---|\n| ccc | d |\n';
  // "─" is 2 columns: padding is 2 spaces and every column width is even (ccc: 3 -> 4), so
  // each "─" lies under 2 columns of the rows above and below.
  assert.equal(render(table, wide), lines('   a    │  bb', '────┼───', '  ccc   │  d'));
});

test('anchors map source lines to reader lines and back', () => {
  const markdown = '# A\n\ntext\nmore\n\n- x\n- y\n\n> q\n';
  const { lines: out, anchors } = renderReader(parse(parser, markdown), narrow);
  assert.deepEqual(out, ['# A', '', 'text', 'more', '', '• x', '• y', '', '│ q']);
  assert.equal(mapLine(anchors, 0, 'source'), 0);
  assert.equal(mapLine(anchors, 3, 'source'), 2, 'inside a paragraph: its first line');
  assert.equal(mapLine(anchors, 6, 'source'), 6, 'second list item');
  assert.equal(mapLine(anchors, 8, 'source'), 8);
  assert.equal(mapLine(anchors, 6, 'line'), 6);
  assert.equal(mapLine(anchors, 4, 'line'), 2, 'a blank line maps to the block before it');
  assert.equal(mapLine([], 5, 'line'), 0);
});
