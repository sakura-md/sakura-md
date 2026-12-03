import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLUGIN_ID } from '../../scripts/lib/plugin-files.mjs';
import { colorRef, readerTypeIni, REGEX_KEYWORDS, TYPE_INTS } from '../../scripts/lib/reader-type.mjs';
import { READER_EXTENSION } from '../../src/core/reader-session.js';

function parseIni(text) {
  assert.equal(text.charCodeAt(0), 0xfeff, 'UTF-8 BOM');
  const sections = new Map();
  let current;
  for (const line of text.slice(1).split('\r\n')) {
    if (line === '' || line.startsWith(';')) continue;
    const section = /^\[(.+)\]$/.exec(line);
    if (section) sections.set(section[1], (current = new Map()));
    else current.set(line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1));
  }
  return sections;
}

test('colors are written as COLORREF (blue, green, red)', () => {
  assert.equal(colorRef('005fff'), 'ff5f00');
  assert.throws(() => colorRef('#005fff'), /not an rrggbb color/);
});

test('the type matches reader files and uses the plugin outline', () => {
  const ini = parseIni(readerTypeIni('ja'));
  assert.equal(ini.get('Types').get('szTypeName'), 'Markdown リーダー (sakura-md)');
  assert.equal(ini.get('Types').get('szTypeExts'), READER_EXTENSION);
  assert.equal(ini.get('TypeEx').get('szPluginOutlineId'), PLUGIN_ID);
  assert.equal(ini.get('Info').get('vStructureVersion'), '182');
  assert.equal(parseIni(readerTypeIni('en')).get('Types').get('szTypeName'), 'Markdown reader (sakura-md)');
});

/**
 * The name and extensions a type gets when Sakura 2.4 imports the file, following
 * CDlgTypeList::Import and CImpExpType::Import (sakura_core/typeprop): the file is read over the
 * basic type, whose index is 0; the index comes only from "nInts"; and an index of 0 makes the
 * import reset the name and extensions to the basic type's.
 */
function importedNameAndExtensions(types) {
  const basic = { index: 0, name: '基本', extensions: '' };
  const index = types.has('nInts') ? Number(types.get('nInts').split(',')[0]) : basic.index;
  if (index === 0) return { name: basic.name, extensions: basic.extensions };
  return { name: types.get('szTypeName'), extensions: types.get('szTypeExts') };
}

test('an import keeps the name and extensions of the reader type', () => {
  for (const language of ['ja', 'en']) {
    const types = parseIni(readerTypeIni(language)).get('Types');
    assert.deepEqual(importedNameAndExtensions(types), {
      name: types.get('szTypeName'),
      extensions: READER_EXTENSION,
    });
  }
  // Without "nInts" the import would add a second "基本" type that matches no file.
  assert.deepEqual(importedNameAndExtensions(new Map([['szTypeName', 'x']])), { name: '基本', extensions: '' });
});

test('nInts has the twelve integers Sakura reads, in its order', () => {
  const values = parseIni(readerTypeIni('ja')).get('Types').get('nInts').split(',');
  assert.equal(values.length, TYPE_INTS.length);
  assert.equal(TYPE_INTS.length, 12, 'ShareData_IO_Type_One reads 12 values');
  values.forEach((value) => assert.match(value, /^-?\d+$/));
  assert.notEqual(Number(values[0]), 0);
});

test('regex keywords are numbered from 000 in order and use the syntax Sakura accepts', () => {
  const types = parseIni(readerTypeIni('ja')).get('Types');
  REGEX_KEYWORDS.forEach((keyword, i) => {
    const value = types.get(`RxKey[${String(i).padStart(3, '0')}]`);
    // CRegexKeyword::RegexKeyCheckSyntax: "/pattern/k"; the color item comes first.
    assert.match(value, /^RK[1-9A],\/.+\/k$/);
    assert.ok(types.has(`C[${keyword.item}]`), `color of ${keyword.item}`);
    assert.doesNotThrow(() => new RegExp(keyword.pattern), keyword.pattern);
  });
  assert.ok(!types.has(`RxKey[${String(REGEX_KEYWORDS.length).padStart(3, '0')}]`));
  // Each color item has show, bold, text color, background color, underline.
  for (const [key, value] of types)
    if (key.startsWith('C[')) assert.match(value, /^[01],[01],[0-9a-f]{6},[0-9a-f]{6},[01]$/);
});

test('the regex keywords color what the reader view writes', () => {
  const sample = new Map([
    ['RK1', '# Title'],
    ['RK2', '### Section'],
    ['RK3', 'a **strong** b'],
    ['RK4', 'a *emphasis* b'],
    ['RK5', '~~gone~~'],
    ['RK6', 'run `npm test`'],
    ['RK7', '┃ const a = 1;'],
    ['RK8', '────┼────'],
    ['RK9', 'Image: a cat → cat.png'],
  ]);
  for (const keyword of REGEX_KEYWORDS) {
    assert.match(sample.get(keyword.item), new RegExp(keyword.pattern), keyword.item);
  }
  const emphasis = REGEX_KEYWORDS.find((keyword) => keyword.item === 'RK4');
  assert.doesNotMatch('2 * 3 * 4', new RegExp(emphasis.pattern), 'a lone asterisk is not emphasis');
});
