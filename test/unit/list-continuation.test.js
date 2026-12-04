import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBlockParser, createParser, parse } from '../../src/core/markdown.js';
import { continuationEdit } from '../../src/core/list-continuation.js';

const blockParser = createBlockParser();
const CURSOR = '‸';

/**
 * Presses Enter at CURSOR as Sakura does (a line break, then automatic indentation: the spaces
 * and tabs that start the line), runs list continuation, and returns the document with CURSOR
 * where the cursor ends up.
 */
function enter(markdown, { autoIndent = true } = {}) {
  const at = markdown.indexOf(CURSOR);
  const before = markdown.slice(0, at);
  const lineStart = before.lastIndexOf('\n') + 1;
  let indent = '';
  if (autoIndent) {
    while (' \t'.includes(before.charAt(lineStart + indent.length)) && lineStart + indent.length < at) {
      indent += before.charAt(lineStart + indent.length);
    }
  }
  const text = before + '\n' + indent + markdown.slice(at + 1);
  const line = before.split('\n').length;
  const column = indent.length;
  // Sakura does not count an empty last line.
  const lines = text.split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();

  const edit = continuationEdit(parse(blockParser, lines.join('\n')), lines, line, column);
  const offset = (l, c) => text.split('\n').slice(0, l).join('\n').length + (l > 0 ? 1 : 0) + c;
  if (edit === null) return text.slice(0, offset(line, column)) + CURSOR + text.slice(offset(line, column));
  const from = offset(edit.fromLine, edit.fromColumn);
  const to = offset(edit.toLine, edit.toColumn);
  return text.slice(0, from) + edit.text + CURSOR + text.slice(to);
}

test('the cases of issue #5', () => {
  assert.equal(enter('- item‸'), '- item\n- ‸');
  assert.equal(enter('1. item‸'), '1. item\n2. ‸');
  assert.equal(enter('> quote‸'), '> quote\n> ‸');
  assert.equal(enter('- [ ] todo‸'), '- [ ] todo\n- [ ] ‸');
  assert.equal(enter('- parent\n  - nested‸'), '- parent\n  - nested\n  - ‸');
  assert.equal(enter('- parent\n  - nested‸', { autoIndent: false }), '- parent\n  - nested\n  - ‸');
});

test('an empty item ends the list: the marker goes and no line is added', () => {
  assert.equal(enter('- a\n- ‸'), '- a\n‸');
  assert.equal(enter('- a\n- [ ] ‸'), '- a\n‸');
  assert.equal(enter('- a\n- [x]‸'), '- a\n‸');
  assert.equal(enter('1. a\n2. ‸'), '1. a\n‸');
  assert.equal(enter('> - a\n> - ‸'), '> - a\n> ‸');
  assert.equal(enter('- ‸'), '‸');
});

test('an empty nested item becomes the next item of the outer list', () => {
  assert.equal(enter('- a\n  - b\n  - ‸'), '- a\n  - b\n- ‸');
  assert.equal(enter('1. a\n   - b\n   - ‸'), '1. a\n   - b\n2. ‸');
  assert.equal(enter('- [ ] a\n  - b\n  - ‸'), '- [ ] a\n  - b\n- [ ] ‸');
  assert.equal(enter('> 1.  a\n>     - b\n>     - ‸'), '> 1.  a\n>     - b\n> 2.  ‸');
});

test('markers: bullets, numbers with their width and delimiter, task boxes, spacing', () => {
  assert.equal(enter('* a‸'), '* a\n* ‸');
  assert.equal(enter('+ a‸'), '+ a\n+ ‸');
  assert.equal(enter('1) a‸'), '1) a\n2) ‸');
  assert.equal(enter('9. a‸'), '9. a\n10. ‸');
  assert.equal(enter('09. a‸'), '09. a\n10. ‸');
  assert.equal(enter('007. a‸'), '007. a\n008. ‸');
  assert.equal(enter('3. a\n4. b‸'), '3. a\n4. b\n5. ‸');
  assert.equal(enter('- [x] done‸'), '- [x] done\n- [ ] ‸');
  assert.equal(enter('1. [X] done‸'), '1. [X] done\n2. [ ] ‸');
  assert.equal(enter('- [ ]not a task‸'), '- [ ]not a task\n- ‸');
  assert.equal(enter('-   a‸'), '-   a\n-   ‸');
  assert.equal(enter('-\ta‸'), '-\ta\n-\t‸');
});

test('containers on the same line: outer markers become spaces, quote markers stay', () => {
  assert.equal(enter('- - a‸'), '- - a\n  - ‸');
  assert.equal(enter('- > a‸'), '- > a\n  > ‸');
  assert.equal(enter('> 1. a‸'), '> 1. a\n> 2. ‸');
  assert.equal(enter('> > a‸'), '> > a\n> > ‸');
  assert.equal(enter('>a‸'), '>a\n>‸');
  assert.equal(enter('- a\n\n  > b‸'), '- a\n\n  > b\n  > ‸');
});

test('the text after the cursor moves down after the new markup', () => {
  assert.equal(enter('- it‸em'), '- it\n- ‸em');
  assert.equal(enter('> quo‸te'), '> quo\n> ‸te');
  assert.equal(enter('- a\n- ‸b'), '- a\n- \n- ‸b');
});

test('a later line of a paragraph keeps the container markup, without a new marker', () => {
  assert.equal(enter('- a\n  b‸'), '- a\n  b\n  ‸');
  assert.equal(enter('- a\n  b‸', { autoIndent: false }), '- a\n  b\n  ‸');
  assert.equal(enter('- a\n\n  second paragraph‸'), '- a\n\n  second paragraph\n  ‸');
  assert.equal(enter('> a\n> b‸'), '> a\n> b\n> ‸');
  assert.equal(enter('> a\nlazy‸'), '> a\nlazy\n‸');
});

test('nothing happens outside paragraphs in containers', () => {
  const unchanged = [
    'text‸',
    '-a‸',
    '#tag‸',
    '```\n- in a code block‸\n```',
    '- a\n\n  ```\n  code‸\n  ```',
    '-     indented code in an item‸',
    '> # heading in a quote‸',
    '> | a |\n> | - |‸',
    '- a\n  ---‸',
    '<div>\n- in HTML‸\n</div>',
    '> a\n>‸',
    '‸- a',
  ];
  for (const markdown of unchanged) {
    const at = markdown.indexOf(CURSOR);
    const lineStart = markdown.lastIndexOf('\n', at) + 1;
    let indent = '';
    while (' \t'.includes(markdown.charAt(lineStart + indent.length)) && lineStart + indent.length < at) {
      indent += markdown.charAt(lineStart + indent.length);
    }
    const expected = markdown.slice(0, at) + '\n' + indent + CURSOR + markdown.slice(at + 1);
    assert.equal(enter(markdown), expected, JSON.stringify(markdown));
  }
});

test('Enter inside the markup of an empty item changes nothing', () => {
  assert.equal(enter('- a\n-‸'), '- a\n-\n‸');
  assert.equal(enter('- a\n-‸ b'), '- a\n-\n‸ b');
});

test('the block parser sees the same blocks as the full parser', () => {
  const markdown = '# a\n\n- b\n  - c\n\n> d\n> 1. e\n\n```\nf\n```\n\n| g |\n| - |\n';
  const blocks = (parser) =>
    parse(parser, markdown)
      .filter((token) => token.type !== 'inline')
      .map((token) => [token.type, token.map && token.map.join('-'), token.meta && JSON.stringify(token.meta)]);
  assert.deepEqual(blocks(blockParser), blocks(createParser()));
  assert.ok(parse(blockParser, markdown).every((token) => token.type !== 'inline' || token.children.length === 0));
});
